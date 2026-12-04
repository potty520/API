package com.example.ingestion.scheduler;

import org.quartz.CronExpression;

import java.text.ParseException;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;

public final class CronSupport {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");

    private CronSupport() {}

    public static String normalize(String input) {
        String text = input == null ? "" : input.trim().replaceAll("\\s+", " ");
        String[] fields = text.split(" ");
        if (fields.length == 5) {
            text = "0 " + text;
            fields = text.split(" ");
        }
        if (fields.length != 6 && fields.length != 7) throw new IllegalArgumentException("Cron 必须是 6 位或 7 位 Quartz 表达式");
        if (fields[3].equals("*") && fields[5].equals("*")) fields[5] = "?";
        checkSingleValue(fields[0], 0, 59, "秒");
        checkSingleValue(fields[1], 0, 59, "分钟");
        checkSingleValue(fields[2], 0, 23, "小时");
        checkSingleValue(fields[3], 1, 31, "日期");
        checkSingleValue(fields[4], 1, 12, "月份");
        checkSingleValue(fields[5], 1, 7, "星期");
        return String.join(" ", fields);
    }

    // Quartz interprets some out-of-range numbers as internal wildcard markers.
    private static void checkSingleValue(String field, int min, int max, String label) {
        if (!field.matches("[0-9]+")) return;
        int value = Integer.parseInt(field);
        if (value < min || value > max) {
            throw new IllegalArgumentException(label + "须在 " + min + "–" + max + " 之间");
        }
    }

    public static List<LocalDateTime> nextRuns(String input, int count) {
        try {
            CronExpression expression = new CronExpression(normalize(input));
            expression.setTimeZone(java.util.TimeZone.getTimeZone(ZONE));
            Date cursor = new Date();
            List<LocalDateTime> result = new ArrayList<>();
            for (int i = 0; i < count; i++) {
                cursor = expression.getNextValidTimeAfter(cursor);
                if (cursor == null) break;
                result.add(LocalDateTime.ofInstant(cursor.toInstant(), ZONE));
            }
            return result;
        } catch (ParseException error) {
            throw new IllegalArgumentException(error.getMessage(), error);
        }
    }

    public static boolean valid(String input) {
        try { return CronExpression.isValidExpression(normalize(input)); }
        catch (Exception ignored) { return false; }
    }
}
