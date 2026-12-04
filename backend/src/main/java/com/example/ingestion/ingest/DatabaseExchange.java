package com.example.ingestion.ingest;

import com.example.ingestion.common.ApiException;
import com.example.ingestion.common.Hashing;
import com.example.ingestion.entity.DataSourceConfig;
import com.example.ingestion.entity.InterfaceTask;
import com.example.ingestion.mapper.DataSourceConfigMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Types;
import java.util.*;
import java.util.concurrent.TimeUnit;

@Slf4j
@Service
public class DatabaseExchange {
    private static final int MAX_ROWS = 50_000;
    private static final int MAX_CELLS = 2_000_000;
    private static final long MAX_TEXT_CHARS = 16L * 1024 * 1024;

    public record Read(JsonAnalyzer.Analysis analysis, long durationMs) {}

    private final DataSourceConfigMapper sources;
    private final TargetDatabaseFactory databases;

    public DatabaseExchange(DataSourceConfigMapper sources, TargetDatabaseFactory databases) {
        this.sources = sources;
        this.databases = databases;
    }

    public void validate(InterfaceTask task, DataSourceConfig target) {
        if (task.getReadDatasourceId() == null) throw new ApiException(422, "请选择读取数据源");
        DataSourceConfig source = sources.selectById(task.getReadDatasourceId());
        if (source == null || !Boolean.TRUE.equals(source.getActive())) throw new ApiException(422, "读取数据源不存在或未启用");
        if (target == null || !Boolean.TRUE.equals(target.getActive())) throw new ApiException(422, "写入数据源不存在或未启用");
        if (!"mysql".equalsIgnoreCase(source.getDbType()) || !"mysql".equalsIgnoreCase(target.getDbType())) {
            throw new ApiException(422, "数据交换目前支持 MySQL 到 MySQL");
        }
        String table = task.getReadTable();
        if (table == null || !table.matches("[\\p{L}_][\\p{L}\\p{N}_]{0,63}")) {
            throw new ApiException(422, "请输入读取数据源中的单个表名");
        }
        String key = task.getUniqueKey();
        if (key == null || key.isBlank()) throw new ApiException(422, "请填写读取表的单列唯一键");
        if (table.equalsIgnoreCase(task.getTableName()) && source.getId().equals(target.getId())) {
            throw new ApiException(422, "读取表和写入表必须不同");
        }
    }

    public Read read(InterfaceTask task, boolean preview) {
        long started = System.nanoTime();
        DataSourceConfig target = sources.selectById(task.getDatasourceId());
        validate(task, target);
        DataSourceConfig source = sources.selectById(task.getReadDatasourceId());
        int limit = preview ? 200 : MAX_ROWS + 1;
        try (TargetDatabase database = databases.create(source); Connection connection = database.open()) {
            connection.setReadOnly(true);
            if (task.getReadTable().equalsIgnoreCase(task.getTableName())) {
                try (TargetDatabase output = databases.create(target); Connection targetConnection = output.open()) {
                    if (identity(connection).equalsIgnoreCase(identity(targetConnection))) {
                        throw new ApiException(422, "读取表和写入表指向同一张表");
                    }
                }
            }
            try (Statement statement = connection.createStatement(ResultSet.TYPE_FORWARD_ONLY, ResultSet.CONCUR_READ_ONLY)) {
                statement.setQueryTimeout(task.getTimeoutSec());
                // Connector/J streams rather than buffering the whole source response.
                statement.setFetchSize(Integer.MIN_VALUE);
                try (ResultSet rows = statement.executeQuery("SELECT * FROM `" + task.getReadTable() + "` LIMIT " + limit)) {
                    JsonAnalyzer.Analysis analysis = readRows(rows, task.getUniqueKey(), preview);
                    return new Read(analysis, TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started));
                }
            }
        } catch (SQLException error) {
            log.warn("Could not read exchange source for task {}", task.getId(), error);
            throw new ApiException(422, "无法读取源表，请检查表名、连接和 SELECT 权限");
        }
    }

    private String identity(Connection connection) throws SQLException {
        try (Statement statement = connection.createStatement();
             ResultSet result = statement.executeQuery("SELECT CONCAT(@@server_uuid, '/', DATABASE())")) {
            if (!result.next() || result.getString(1) == null) throw new ApiException(422, "请给读写数据源指定数据库");
            return result.getString(1);
        }
    }

    private JsonAnalyzer.Analysis readRows(ResultSet result, String sourceKey, boolean preview) throws SQLException {
        ResultSetMetaData metadata = result.getMetaData();
        Map<String, JsonAnalyzer.ColumnDef> columns = new LinkedHashMap<>();
        Map<String, String> mapping = new LinkedHashMap<>();
        Map<String, Integer> indexes = new LinkedHashMap<>();
        Set<String> sourceColumns = new HashSet<>();
        for (int i = 1; i <= metadata.getColumnCount(); i++) sourceColumns.add(metadata.getColumnLabel(i).toLowerCase(Locale.ROOT));
        boolean platformTable = sourceColumns.containsAll(Set.of("_record_hash", "_task_id", "_batch_id"));
        String key = null;
        for (int i = 1; i <= metadata.getColumnCount(); i++) {
            String sourceName = metadata.getColumnLabel(i);
            if (platformTable && (TargetDatabase.SYSTEM_COLUMNS.containsKey(sourceName.toLowerCase(Locale.ROOT)) || "_id".equalsIgnoreCase(sourceName))) continue;
            String column = JsonAnalyzer.snake(sourceName);
            if (!Character.isLetter(column.codePointAt(0))) column = "f_" + column;
            if (columns.containsKey(column)) throw new ApiException(422, "源字段转换后列名重复: " + column);
            JsonAnalyzer.ColumnDef type = columnType(metadata, i);
            if (sourceName.equalsIgnoreCase(sourceKey)) {
                if ("text".equals(type.type())) throw new ApiException(422, "唯一键必须为可索引的数字或短文本列");
                key = column;
            }
            columns.put(column, type);
            mapping.put(column, sourceName);
            indexes.put(column, i);
        }
        if (key == null) throw new ApiException(422, "源表没有可用的唯一键列: " + sourceKey);

        List<Map<String, Object>> output = new ArrayList<>();
        Set<Object> keys = new HashSet<>();
        long textChars = 0;
        while (result.next()) {
            if (!preview && (output.size() >= MAX_ROWS || (long) (output.size() + 1) * indexes.size() > MAX_CELLS)) {
                throw new ApiException(422, "源表超过单次读取上限，请用源视图缩小行数或列数");
            }
            Map<String, Object> row = new LinkedHashMap<>();
            for (var entry : indexes.entrySet()) {
                String column = entry.getKey();
                int i = entry.getValue();
                Object value = switch (columns.get(column).type()) {
                    case "integer", "bigint", "decimal" -> result.getBigDecimal(i);
                    default -> result.getString(i);
                };
                if (value instanceof String text) {
                    textChars += text.length();
                    if (textChars > MAX_TEXT_CHARS) throw new ApiException(422, "源数据文本超过单次 1600 万字符，请缩小读取范围");
                }
                row.put(column, value);
            }
            Object keyValue = row.get(key);
            if (keyValue instanceof String text && text.endsWith(" ")) {
                throw new ApiException(422, "唯一键带末尾空格，请在源视图中清理后重试");
            }
            Object canonicalKey = keyValue instanceof String text ? text.toLowerCase(Locale.ROOT)
                    : keyValue instanceof java.math.BigDecimal number ? number.stripTrailingZeros() : keyValue;
            if (canonicalKey == null || (canonicalKey instanceof String text && text.isBlank()) || !keys.add(canonicalKey)) {
                throw new ApiException(422, "源唯一键存在空值或重复值: " + sourceKey);
            }
            row.put("_record_hash", Hashing.sha256(row));
            row.put("_source_index", output.size());
            output.add(row);
        }
        return new JsonAnalyzer.Analysis(columns, output, Map.of(), mapping, 0);
    }

    private JsonAnalyzer.ColumnDef columnType(ResultSetMetaData metadata, int column) throws SQLException {
        int precision = metadata.getPrecision(column);
        int scale = metadata.getScale(column);
        return switch (metadata.getColumnType(column)) {
            case Types.TINYINT, Types.SMALLINT -> new JsonAnalyzer.ColumnDef("integer", 0);
            case Types.INTEGER -> new JsonAnalyzer.ColumnDef(metadata.isSigned(column) ? "integer" : "bigint", 0);
            case Types.BIGINT -> new JsonAnalyzer.ColumnDef(metadata.isSigned(column) ? "bigint" : "string", 20);
            case Types.DECIMAL, Types.NUMERIC -> new JsonAnalyzer.ColumnDef(scale <= 6 && precision - scale <= 12 ? "decimal" : "string", precision + 2);
            case Types.CHAR, Types.VARCHAR, Types.NCHAR, Types.NVARCHAR ->
                    new JsonAnalyzer.ColumnDef(precision > 255 ? "text" : "string", precision);
            case Types.LONGVARCHAR, Types.LONGNVARCHAR, Types.CLOB -> new JsonAnalyzer.ColumnDef("text", 0);
            case Types.BOOLEAN, Types.BIT, Types.DATE, Types.TIME, Types.TIMESTAMP,
                 Types.FLOAT, Types.REAL, Types.DOUBLE -> new JsonAnalyzer.ColumnDef("string", 64);
            default -> throw new ApiException(422, "源字段类型暂不支持: " + metadata.getColumnLabel(column) + " (" + metadata.getColumnTypeName(column) + ")");
        };
    }
}
