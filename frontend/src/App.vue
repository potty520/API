<template>
  <div v-if="!user" class="login-shell">
    <section class="login-brand" aria-labelledby="login-brand-title">
      <div class="brand-mark"><span class="brand-square">{ }</span><strong>JSON 数据接入中心</strong></div>
      <div class="login-story">
        <h1 id="login-brand-title">接口数据<br />自动同步入库</h1>
        <div class="login-pipeline" aria-label="从接口读取 JSON 并写入目标库">
          <div><code>GET</code><span>接口请求</span></div>
          <span aria-hidden="true">→</span>
          <div><code>{ JSON }</code><span>结构解析</span></div>
          <span aria-hidden="true">→</span>
          <div><code>SQL</code><span>目标数据库</span></div>
        </div>
      </div>
    </section>
    <section class="login-panel">
      <el-form class="login-form" :model="loginForm" label-position="top" @submit.prevent="login">
        <h2>登录工作台</h2>
        <el-form-item label="账号"><el-input v-model="loginForm.username" autocomplete="username" placeholder="输入账号" /></el-form-item>
        <el-form-item label="密码"><el-input v-model="loginForm.password" type="password" show-password autocomplete="current-password" placeholder="输入密码" /></el-form-item>
        <el-button class="login-submit" type="primary" native-type="submit" :loading="loginLoading">登录</el-button>
        <div v-if="initialLogin" class="login-setup">
          <h3>首次登录</h3>
          <dl>
            <div><dt>管理员账号</dt><dd><code>{{ initialLogin.username }}</code></dd></div>
            <div><dt>初始密码</dt><dd><code>{{ initialLogin.password }}</code></dd></div>
          </dl>
          <el-button text type="primary" @click="fillInitialLogin">填入初始账号和密码</el-button>
        </div>
      </el-form>
    </section>
  </div>

  <div v-else class="app-shell">
    <aside class="sidebar">
      <div class="sidebar-brand">
        <span class="brand-square">J</span>
        <div><strong>JSON 接入中心</strong></div>
      </div>
      <div class="nav-scroll">
        <template v-for="group in navGroups" :key="group.name">
          <div class="nav-group-title">{{ group.name }}</div>
          <button v-for="item in group.items" :key="item.key" class="nav-item" :class="{ active: page === item.key }" :title="item.title" @click="selectPage(item.key)">
            <el-icon><component :is="item.icon" /></el-icon><span>{{ item.title }}</span>
          </button>
        </template>
      </div>
      <div class="sidebar-user">
        <span class="avatar">{{ user.displayName.slice(0, 1) }}</span>
        <div><strong>{{ user.displayName }}</strong><span>{{ user.role }}</span></div>
        <div class="sidebar-actions">
          <el-button text circle title="修改密码" @click="openPasswordDialog"><el-icon><Key /></el-icon></el-button>
          <el-button text circle title="退出登录" @click="logout"><el-icon><SwitchButton /></el-icon></el-button>
        </div>
      </div>
    </aside>

    <main class="workspace">
      <header class="topbar">
        <div class="page-heading"><h1>{{ currentPage.title }}</h1><p>{{ currentPage.subtitle }}</p></div>
        <div class="top-actions"><el-button :loading="loading" @click="refreshPage"><el-icon><Refresh /></el-icon>刷新</el-button></div>
      </header>
      <section class="content" v-loading="loading">
        <template v-if="page === 'dashboard'">
          <div v-if="can('tasks') || can('data')" class="workspace-shortcuts">
            <el-button v-if="can('tasks')" type="primary" @click="createTaskFromDashboard"><el-icon><Plus /></el-icon>新建任务</el-button>
            <el-button v-if="can('tasks')" @click="selectPage('tasks')">管理任务</el-button>
            <el-button v-if="can('data')" @click="selectPage('data')">查看入库数据</el-button>
          </div>
          <div class="kpi-grid">
            <div class="kpi"><div><span>接口任务</span><strong>{{ number(dashboard.stats.total) }}</strong><small>启用 {{ number(dashboard.stats.enabled) }}</small></div><div class="kpi-icon blue"><el-icon><Tickets /></el-icon></div></div>
            <div class="kpi"><div><span>今日执行</span><strong>{{ number(dashboard.today.runs) }}</strong><small>成功率 {{ successRate }}%</small></div><div class="kpi-icon green"><el-icon><VideoPlay /></el-icon></div></div>
            <div class="kpi"><div><span>今日写入</span><strong>{{ number((dashboard.today.inserted || 0) + (dashboard.today.updated || 0)) }}</strong><small>新增 {{ number(dashboard.today.inserted) }} / 更新 {{ number(dashboard.today.updated) }}</small></div><div class="kpi-icon amber"><el-icon><DataLine /></el-icon></div></div>
            <div class="kpi"><div><span>待处理异常</span><strong>{{ number(dashboard.alerts.length) }}</strong><small>待配主键 {{ number(dashboard.stats.pendingKey) }}</small></div><div class="kpi-icon red"><el-icon><Warning /></el-icon></div></div>
          </div>
          <div class="dashboard-grid">
            <section class="panel">
              <div class="panel-header"><div><h2>最近执行记录</h2><p>手动与调度任务</p></div><el-tag effect="plain">{{ dashboard.recent.length }} 条</el-tag></div>
              <div class="panel-body">
                <div v-for="run in dashboard.recent" :key="run.id" class="run-row"><span class="signal" :class="run.status === '成功' ? '' : run.status === '失败' ? 'fail' : 'warn'"></span><div><strong>{{ run.taskName }} · {{ run.syncMode }}</strong><p>拉取 {{ number(run.totalCount) }}，新增 {{ number(run.insertedCount) }}，更新 {{ number(run.updatedCount) }}，跳过 {{ number(run.skippedCount) }} · {{ number(run.durationMs) }}ms</p></div><time>{{ dateTime(run.startedAt) }}</time></div>
                <el-empty v-if="!dashboard.recent.length" description="尚无执行记录" :image-size="64" />
              </div>
            </section>
            <section class="panel">
              <div class="panel-header"><div><h2>异常告警</h2><p>失败与配置风险</p></div></div>
              <div class="panel-body">
                <div v-for="alert in dashboard.alerts" :key="alert.id" class="run-row"><span class="signal" :class="alert.levelName === '错误' ? 'fail' : 'warn'"></span><div><strong>{{ alert.title }}</strong><p>{{ alert.taskName }} · {{ alert.message }}</p></div><time>{{ dateTime(alert.createdAt) }}</time></div>
                <el-empty v-if="!dashboard.alerts.length" description="当前没有未处理告警" :image-size="64" />
              </div>
            </section>
          </div>
        </template>

        <template v-else-if="page === 'tasks' || page === 'exchange'">
          <div class="toolbar">
            <div class="filters">
              <el-input v-model="taskFilters.search" class="wide-filter" clearable placeholder="搜索任务名称、编码或地址" @clear="refreshPage" @keyup.enter="refreshPage" />
              <el-select v-model="taskFilters.status" clearable placeholder="全部状态" @change="refreshPage"><el-option v-for="status in taskStatuses" :key="status" :label="status" :value="status" /></el-select>
              <el-button @click="refreshPage">搜索</el-button>
            </div>
            <el-button v-if="can('tasks')" type="primary" @click="openTaskDialog()"><el-icon><Plus /></el-icon>{{ page === 'exchange' ? '新增交换任务' : '新增接口任务' }}</el-button>
          </div>
          <el-table :data="visibleTasks" stripe empty-text="没有符合条件的任务">
            <el-table-column :label="page === 'exchange' ? '交换任务' : '接口任务'" min-width="255">
              <template #default="{ row }">
                <button type="button" class="task-name-link" @click="showTaskDetail(row.id)">{{ row.name }}</button>
                <div v-if="row.sourceType === 'database'" class="table-secondary task-connection">{{ sources.find(source => source.id === row.readDatasourceId)?.name || '读取数据源' }} · {{ row.readTable }}</div>
                <div v-else class="table-secondary task-connection" :title="row.url">{{ row.method }} · {{ row.url }}</div>
              </template>
            </el-table-column>
            <el-table-column label="写入目标" min-width="180">
              <template #default="{ row }">
                <span class="mono">{{ row.tableName }}</span>
                <div class="table-secondary">{{ row.datasourceName }}</div>
              </template>
            </el-table-column>
            <el-table-column label="执行计划" min-width="160">
              <template #default="{ row }">
                <span :class="{ muted: !row.enabled }">{{ scheduleLabel(row) }}</span>
                <div v-if="row.enabled && row.nextRunAt" class="table-secondary">下次 {{ dateTime(row.nextRunAt) }}</div>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="110">
              <template #default="{ row }"><el-tag size="small" :type="statusType(taskRunning(row.id) ? '执行中' : row.status)">{{ taskRunning(row.id) ? '执行中' : row.status }}</el-tag></template>
            </el-table-column>
            <el-table-column label="操作" fixed="right" width="190">
              <template #default="{ row }">
                <div class="task-actions">
                  <el-button v-if="can('execute')" size="small" type="primary" plain :disabled="taskRunning(row.id)" @click="executeTask(row)">执行</el-button>
                  <el-button v-if="can('tasks')" size="small" @click="openTaskDialog(row)">编辑</el-button>
                  <el-dropdown trigger="click">
                    <el-button size="small">更多</el-button>
                    <template #dropdown>
                      <el-dropdown-menu>
                        <el-dropdown-item @click="showTaskDetail(row.id)">详情与测试</el-dropdown-item>
                        <el-dropdown-item v-if="can('data')" @click="viewTaskData(row.id)">查看入库数据</el-dropdown-item>
                        <el-dropdown-item v-if="can('logs')" @click="viewTaskRuns(row.id)">查看执行记录</el-dropdown-item>
                        <el-dropdown-item v-if="can('tasks') && row.enabled" divided @click="toggleTask(row)">暂停定时执行</el-dropdown-item>
                        <el-dropdown-item v-if="can('tasks') && !row.enabled" divided @click="openTaskDialog(row, 'target')">设置定时执行</el-dropdown-item>
                      </el-dropdown-menu>
                    </template>
                  </el-dropdown>
                </div>
              </template>
            </el-table-column>
          </el-table>
        </template>

        <template v-else-if="page === 'datasources'">
          <div class="toolbar"><div></div><el-button type="primary" @click="openSourceDialog()"><el-icon><Plus /></el-icon>新增数据源</el-button></div>
          <el-table :data="sources" stripe>
            <el-table-column label="数据源" min-width="190"><template #default="{ row }"><div class="table-primary">{{ row.name }}</div><div class="table-secondary mono">{{ row.code }}</div></template></el-table-column>
            <el-table-column label="类型" width="120"><template #default="{ row }"><el-tag effect="plain">{{ dbLabel(row.dbType) }}</el-tag></template></el-table-column>
            <el-table-column label="连接目标" min-width="280"><template #default="{ row }"><span class="mono">{{ sourceTarget(row) }}</span></template></el-table-column>
            <el-table-column label="状态" width="90"><template #default="{ row }"><el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '禁用' }}</el-tag></template></el-table-column>
            <el-table-column label="最近测试" min-width="150"><template #default="{ row }"><el-tag size="small" :type="row.lastTestStatus === '成功' ? 'success' : row.lastTestStatus === '失败' ? 'danger' : 'info'">{{ row.lastTestStatus }}</el-tag><span class="muted"> {{ row.lastTestMessage }}</span></template></el-table-column>
            <el-table-column label="操作" fixed="right" width="150"><template #default="{ row }"><el-button size="small" type="primary" plain @click="testSource(row)">测试</el-button><el-button size="small" @click="openSourceDialog(row)">编辑</el-button></template></el-table-column>
          </el-table>
        </template>

        <template v-else-if="page === 'runs'">
          <div class="toolbar">
            <div class="filters"><el-select v-model="runFilters.taskId" clearable placeholder="全部任务"><el-option v-for="task in tasks" :key="task.id" :label="task.name" :value="task.id" /></el-select><el-select v-model="runFilters.status" clearable placeholder="全部状态"><el-option v-for="status in ['成功','失败','部分成功','执行中']" :key="status" :label="status" :value="status" /></el-select><el-button @click="loadRuns">查询</el-button></div>
            <el-button @click="exportRuns"><el-icon><Download /></el-icon>导出 CSV</el-button>
          </div>
          <el-table :data="runs" stripe>
            <el-table-column prop="runNo" label="执行编号" min-width="190"><template #default="{ row }"><span class="mono strong">{{ row.runNo }}</span></template></el-table-column>
            <el-table-column prop="taskName" label="任务" min-width="150" />
            <el-table-column label="触发方式" width="110"><template #default="{ row }">{{ row.triggerType === 'schedule' ? '定时执行' : row.triggerType === 'manual' ? '手动执行' : row.triggerType }}</template></el-table-column>
            <el-table-column label="同步模式" width="110"><template #default="{ row }"><el-tag size="small" effect="plain">{{ row.syncMode }}</el-tag></template></el-table-column>
            <el-table-column label="状态" width="100"><template #default="{ row }"><el-tag size="small" :type="statusType(row.status)">{{ row.status }}</el-tag></template></el-table-column>
            <el-table-column label="拉取 / 新增 / 更新" min-width="150"><template #default="{ row }">{{ number(row.totalCount) }} / {{ number(row.insertedCount) }} / {{ number(row.updatedCount) }}</template></el-table-column>
            <el-table-column label="跳过 / 失败" width="120"><template #default="{ row }">{{ number(row.skippedCount) }} / {{ number(row.failedCount) }}</template></el-table-column>
            <el-table-column label="耗时" width="90"><template #default="{ row }">{{ number(row.durationMs) }}ms</template></el-table-column>
            <el-table-column label="开始时间" min-width="165"><template #default="{ row }">{{ dateTime(row.startedAt) }}</template></el-table-column>
            <el-table-column label="详情" fixed="right" width="75"><template #default="{ row }"><el-button size="small" @click="showRunDetail(row.id)">查看</el-button></template></el-table-column>
          </el-table>
        </template>

        <template v-else-if="page === 'data'">
          <div class="toolbar"><div class="filters"><el-select v-model="dataTaskId" class="wide-filter" placeholder="选择任务" @change="refreshPage"><el-option v-for="task in tasks" :key="task.id" :label="`${task.name} · ${task.tableName}`" :value="task.id" /></el-select></div><span class="muted">目标表：<span class="mono">{{ dataPreview.table || '-' }}</span></span></div>
          <div class="data-table-block"><div class="section-title"><div><h2>主表数据</h2><p class="mono">{{ dataPreview.table }}</p></div><el-tag effect="plain">{{ dataPreview.items.length }} 条</el-tag></div><dynamic-table :rows="dataPreview.items" /></div>
          <div v-for="child in dataPreview.childTables" :key="child.table" class="data-table-block"><div class="section-title"><div><h2>子表数据</h2><p class="mono">{{ child.table }}</p></div><el-tag effect="plain">{{ child.items.length }} 条</el-tag></div><dynamic-table :rows="child.items" /></div>
          <div class="section-title"><div><h2>结构版本</h2><p>主表字段历史</p></div></div>
          <el-table :data="schemaVersions" stripe><el-table-column prop="versionNo" label="版本" width="80"><template #default="{ row }">V{{ row.versionNo }}</template></el-table-column><el-table-column prop="tableName" label="表名" min-width="150" /><el-table-column label="字段数" width="90"><template #default="{ row }">{{ Object.keys(row.structure || {}).length }}</template></el-table-column><el-table-column prop="batchId" label="批次" min-width="190" /><el-table-column label="创建时间" min-width="165"><template #default="{ row }">{{ dateTime(row.createdAt) }}</template></el-table-column></el-table>
        </template>

        <template v-else-if="page === 'alerts'">
          <el-table :data="alerts" stripe>
            <el-table-column label="等级" width="90"><template #default="{ row }"><el-tag :type="row.levelName === '错误' ? 'danger' : 'warning'">{{ row.levelName }}</el-tag></template></el-table-column>
            <el-table-column prop="title" label="告警标题" min-width="190" />
            <el-table-column prop="taskName" label="任务" min-width="150" />
            <el-table-column prop="message" label="详情" min-width="360" />
            <el-table-column label="状态" width="90"><template #default="{ row }"><el-tag :type="row.status === '已处理' ? 'success' : 'warning'">{{ row.status }}</el-tag></template></el-table-column>
            <el-table-column label="发生时间" min-width="165"><template #default="{ row }">{{ dateTime(row.createdAt) }}</template></el-table-column>
            <el-table-column label="操作" fixed="right" width="85"><template #default="{ row }"><el-button v-if="row.status === '未处理'" size="small" @click="resolveAlert(row)">处理</el-button><span v-else>-</span></template></el-table-column>
          </el-table>
        </template>

        <template v-else-if="page === 'settings'">
          <div class="settings-grid">
            <section class="panel">
              <div class="panel-header"><div><h2>运行概览</h2><p>查看当前调度和入库配置</p></div></div>
              <dl class="runtime-summary">
                <div v-for="item in runtimeSettings" :key="item.key">
                  <dt>{{ item.label }}</dt><dd>{{ item.value }}</dd>
                </div>
              </dl>
            </section>
            <section class="panel"><div class="panel-header"><div><h2>角色账号</h2><p>权限隔离</p></div></div><el-table :data="settingsData.users"><el-table-column prop="username" label="账号" /><el-table-column prop="displayName" label="姓名" /><el-table-column prop="roleName" label="角色" /><el-table-column label="状态"><template #default="{ row }"><el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '禁用' }}</el-tag><el-tag v-if="row.mustChangePassword" type="warning" size="small">待改密</el-tag></template></el-table-column><el-table-column v-if="can('*')" label="操作" width="110"><template #default="{ row }"><el-button size="small" text type="primary" @click="resetUserPassword(row)">重置密码</el-button></template></el-table-column></el-table></section>
          </div>
          <div class="section-title"><div><h2>审计日志</h2><p>配置与执行操作</p></div></div>
          <el-table :data="settingsData.audits" stripe><el-table-column prop="username" label="用户" width="100" /><el-table-column prop="actionName" label="操作" min-width="150" /><el-table-column prop="moduleName" label="模块" width="110" /><el-table-column prop="detailText" label="详情" min-width="220" /><el-table-column label="时间" min-width="165"><template #default="{ row }">{{ dateTime(row.createdAt) }}</template></el-table-column></el-table>
        </template>
      </section>
    </main>

    <el-dialog v-model="taskDialogVisible" :title="`${taskForm.id ? '编辑' : '新增'}${taskIsExchange ? '交换任务' : '接口任务'}`" width="860px" destroy-on-close>
      <el-tabs v-model="taskTab">
        <el-tab-pane label="基本信息" name="base">
          <el-form label-position="top">
            <el-form-item label="任务名称" required><el-input v-model="taskForm.name" placeholder="例如 每日同步订单" /></el-form-item>
            <el-form-item label="描述"><el-input v-model="taskForm.description" type="textarea" :rows="2" placeholder="选填" /></el-form-item>
            <details class="request-details">
              <summary>任务编码与分组</summary>
              <div class="dialog-grid">
                <el-form-item label="任务编码"><el-input v-model="taskForm.code" :placeholder="suggestedTaskCode" /></el-form-item>
                <el-form-item label="任务分组"><el-select v-model="taskForm.groupId" clearable placeholder="不分组"><el-option v-for="group in groups" :key="group.id" :label="group.name" :value="group.id" /></el-select></el-form-item>
              </div>
            </details>
          </el-form>
        </el-tab-pane>
        <el-tab-pane v-if="!taskIsExchange" label="请求配置" name="request" lazy>
          <request-editor :task="taskForm" />
        </el-tab-pane>
        <el-tab-pane label="入库与调度" name="target">
          <el-form label-position="top">
            <div v-if="taskIsExchange" class="dialog-grid">
              <el-form-item label="读取数据源" required>
                <el-select v-model="taskForm.readDatasourceId" placeholder="选择源 MySQL 数据库">
                  <el-option v-for="source in exchangeSources" :key="source.id" :label="source.name" :value="source.id" />
                </el-select>
              </el-form-item>
              <el-form-item label="读取表或视图" required>
                <el-input v-model="taskForm.readTable" placeholder="例如 orders" />
              </el-form-item>
              <el-form-item label="源表唯一键" required>
                <el-input v-model="taskForm.uniqueKey" placeholder="例如 id" />
                <p class="field-note">按该列新增或更新目标记录，源表删除的数据会保留在目标表。</p>
              </el-form-item>
            </div>
            <div class="dialog-grid">
              <el-form-item label="写入数据源" required>
                <el-select v-model="taskForm.datasourceId" placeholder="选择数据库">
                  <el-option v-for="source in (taskIsExchange ? exchangeSources : sources)" :key="source.id" :label="`${source.name} · ${dbLabel(source.dbType)}`" :value="source.id" :disabled="!source.active" />
                </el-select>
              </el-form-item>
              <el-form-item label="目标表名"><el-input v-model="taskForm.tableName" placeholder="留空自动命名" /></el-form-item>
            </div>
            <task-schedule :task="taskForm" />
            <template v-if="taskIsExchange">
              <div class="dialog-actions">
                <el-button plain type="primary" :loading="mappingBusy" @click="loadMappingPreview(false)">预览交换结构</el-button>
              </div>
              <div v-if="mappingPreview" class="exchange-preview">
                <p class="field-note">目标表 {{ mappingPreview.table }} · 唯一列 {{ mappingPreview.uniqueColumn }} · 已读取 {{ mappingPreview.sampleCount }} 条样本</p>
                <el-table :data="Object.entries(mappingPreview.sqlTypes).map(([column, sqlType]) => ({ column, sqlType, path: mappingPreview.fieldMapping[column] }))" max-height="240">
                  <el-table-column prop="path" label="来源列" />
                  <el-table-column prop="column" label="目标列" />
                  <el-table-column prop="sqlType" label="目标字段类型" />
                </el-table>
              </div>
            </template>
            <details class="request-details task-advanced">
              <summary>高级入库设置</summary>
              <div class="dialog-grid">
                <el-form-item v-if="!taskIsExchange" label="响应数据路径"><el-input v-model="taskForm.rootPath" placeholder="例如 data.items，留空自动识别" /></el-form-item>
                <el-form-item v-if="!taskIsExchange" label="业务唯一键"><el-input v-model="taskForm.uniqueKey" placeholder="例如 id，留空按内容去重" /></el-form-item>
                <el-form-item label="失败重试次数"><el-input-number v-model="taskForm.retryCount" :min="0" :max="10" /></el-form-item>
                <el-form-item label="重试间隔（秒）"><el-input-number v-model="taskForm.retryIntervalSec" :min="0" :max="3600" /></el-form-item>
                <el-form-item label="读取超时（秒）"><el-input-number v-model="taskForm.timeoutSec" :min="1" :max="600" /></el-form-item>
                <el-form-item label="数据来源标识"><el-input v-model="taskForm.sourceLabel" placeholder="默认使用接口地址" /></el-form-item>
              </div>
            </details>
          </el-form>
        </el-tab-pane>
        <el-tab-pane v-if="!taskIsExchange" label="字段映射与建表预览" name="mapping">
          <p class="field-note">留空时自动识别全部字段。添加映射后，仅写入列表中的字段。嵌套对象或数组可选择保留为 JSON。</p>
          <div class="dialog-actions mapping-toolbar">
            <el-button :loading="mappingBusy" @click="loadMappingPreview(true)">识别接口字段</el-button>
            <el-select v-if="mappingCandidates.length" v-model="mappingSelection" filterable multiple
                       collapse-tags placeholder="选择要写入的字段" aria-label="选择要写入的字段">
              <el-option v-for="item in mappingCandidates" :key="item.path" :label="item.path" :value="item.path" />
            </el-select>
            <el-button v-if="mappingCandidates.length" :disabled="!mappingSelection.length" @click="addDetectedFields">添加选中字段</el-button>
            <el-button @click="taskForm.fieldRules.push({ path: '', column: '', type: 'auto' })">手动添加</el-button>
          </div>
          <el-table v-if="taskForm.fieldRules.length" :data="taskForm.fieldRules">
            <el-table-column label="来源路径" min-width="190">
              <template #default="{ row }"><el-input v-model="row.path" placeholder="如 user.login" aria-label="来源路径" /></template>
            </el-table-column>
            <el-table-column label="目标列名" min-width="155">
              <template #default="{ row }"><el-input v-model="row.column" aria-label="目标列名" /></template>
            </el-table-column>
            <el-table-column label="存储类型" min-width="135">
              <template #default="{ row }">
                <el-select v-model="row.type" aria-label="存储类型">
                  <el-option label="自动推断" value="auto" />
                  <el-option label="长文本" value="text" />
                  <el-option label="JSON 文本" value="json" />
                </el-select>
              </template>
            </el-table-column>
            <el-table-column width="75">
              <template #default="{ $index }"><el-button text type="danger" @click="taskForm.fieldRules.splice($index, 1)">移除</el-button></template>
            </el-table-column>
          </el-table>
          <div class="dialog-actions">
            <el-button type="primary" plain :loading="mappingBusy" @click="loadMappingPreview(false)">预览建表结构</el-button>
          </div>
          <template v-if="mappingPreview">
            <div class="section-title">
              <div><h2>{{ mappingPreview.table }}</h2><p>唯一列 {{ mappingPreview.uniqueColumn }} · 基于 {{ mappingPreview.sampleCount }} 条样本 · 另有系统管理列</p></div>
            </div>
            <el-table :data="Object.entries(mappingPreview.sqlTypes).map(([column, sqlType]) => ({ column, sqlType, path: mappingPreview.fieldMapping[column] }))">
              <el-table-column prop="path" label="来源路径" />
              <el-table-column prop="column" label="目标列" />
              <el-table-column prop="sqlType" label="数据库类型" />
            </el-table>
            <div v-for="(child, name) in mappingPreview.childTables" :key="name">
              <div class="section-title"><h2>子表 {{ name }}</h2></div>
              <field-table :columns="child.columns" />
            </div>
          </template>
        </el-tab-pane>
      </el-tabs>
      <template #footer>
        <div class="task-footer">
          <el-button v-if="previousTaskTab" @click="taskTab = previousTaskTab">上一步</el-button>
          <div>
            <el-button @click="taskDialogVisible = false">取消</el-button>
            <el-button v-if="nextTaskTab" @click="taskTab = nextTaskTab">下一步</el-button>
            <el-button type="primary" :loading="dialogSaving" @click="saveTask">保存任务</el-button>
          </div>
        </div>
      </template>
    </el-dialog>

    <el-dialog v-model="sourceDialogVisible" :title="sourceForm.id ? '编辑数据源' : '新增数据源'" width="760px">
      <el-form label-position="top">
        <div class="dialog-grid">
          <el-form-item label="数据源名称"><el-input v-model="sourceForm.name" placeholder="例如 业务数据库" /></el-form-item>
          <el-form-item label="数据库类型"><el-select v-model="sourceForm.dbType"><el-option v-for="db in databaseTypes" :key="db.value" :label="db.label" :value="db.value" /></el-select></el-form-item>
          <el-form-item label="主机地址"><el-input v-model="sourceForm.host" /></el-form-item>
          <el-form-item label="端口"><el-input-number v-model="sourceForm.port" :min="1" :max="65535" /></el-form-item>
          <el-form-item label="数据库名"><el-input v-model="sourceForm.databaseName" /></el-form-item>
          <el-form-item v-if="sourceForm.dbType === 'oracle'" label="Oracle 服务名"><el-input v-model="sourceForm.serviceName" /></el-form-item>
          <el-form-item label="用户名"><el-input v-model="sourceForm.username" /></el-form-item>
          <el-form-item label="密码"><el-input v-model="sourceForm.password" type="password" show-password :placeholder="sourceForm.id ? '留空保持原密码' : ''" /></el-form-item>
        </div>
        <details class="request-details" :open="Boolean(sourceForm.jdbcUrl)">
          <summary>高级连接设置</summary>
          <div class="dialog-grid">
            <el-form-item label="数据源编码"><el-input v-model="sourceForm.code" :placeholder="suggestedSourceCode" /></el-form-item>
            <el-form-item label="启用数据源"><el-switch v-model="sourceForm.active" /></el-form-item>
            <el-form-item label="Schema"><el-input v-model="sourceForm.schemaName" /></el-form-item>
            <el-form-item label="完整 JDBC URL"><el-input v-model="sourceForm.jdbcUrl" /></el-form-item>
            <el-form-item label="连接选项 JSON" class="wide json-editor"><el-input v-model="sourceForm.optionsText" type="textarea" :rows="4" /></el-form-item>
          </div>
        </details>
      </el-form>
      <template #footer><el-button @click="sourceDialogVisible = false">取消</el-button><el-button type="primary" :loading="dialogSaving" @click="saveSource">保存数据源</el-button></template>
    </el-dialog>

    <el-dialog v-model="taskDetailVisible" title="接口任务详情" width="900px">
      <template v-if="detailTask">
        <div class="summary-grid"><div class="summary-item"><span>任务编码</span><strong class="mono">{{ detailTask.code }}</strong></div><div class="summary-item"><span>目标表</span><strong class="mono">{{ detailTask.tableName }}</strong></div><div class="summary-item"><span>同步状态</span><strong><el-tag :type="statusType(detailTask.status)">{{ detailTask.status }}</el-tag></strong></div><div class="summary-item"><span>下次执行</span><strong>{{ dateTime(detailTask.nextRunAt) }}</strong></div></div>
        <div class="dialog-actions"><el-button type="primary" plain :loading="testingTask" @click="testTask(detailTask.id)">{{ detailTask.sourceType === 'database' ? '测试读取' : '测试接口与解析' }}</el-button><el-button v-if="can('execute')" type="primary" :disabled="taskRunning(detailTask.id)" @click="executeTask(detailTask)">立即执行</el-button><el-button v-if="can('full') && detailTask.sourceType !== 'database'" type="danger" plain @click="fullRefresh(detailTask)">强制全量重刷</el-button><el-button v-if="can('data')" @click="viewTaskData(detailTask.id)">查看目标数据</el-button></div>
        <template v-if="testResult"><div class="summary-grid"><div class="summary-item"><span>{{ detailTask.sourceType === 'database' ? '读取状态' : 'HTTP 状态' }}</span><strong>{{ testResult.httpStatus ?? '成功' }}</strong></div><div class="summary-item"><span>响应耗时</span><strong>{{ testResult.responseMs }}ms</strong></div><div class="summary-item"><span>{{ detailTask.sourceType === 'database' ? '来源表' : '数据根节点' }}</span><strong class="mono">{{ testResult.detectedRoot }}</strong></div><div class="summary-item"><span>记录数</span><strong>{{ testResult.totalCount }}</strong></div></div><div class="section-title"><h2>主表识别字段</h2></div><field-table :columns="testResult.columns" /><div v-for="(child, name) in testResult.childTables" :key="name"><div class="section-title"><div><h2>子表 {{ name }}</h2><p>{{ child.count }} 条明细</p></div></div><field-table :columns="child.columns" /></div><template v-if="detailTask.sourceType !== 'database'"><div class="section-title"><h2>响应预览</h2></div><pre class="code-block">{{ testResult.rawPreview }}</pre></template></template>
        <div class="section-title"><div><h2>结构版本</h2><p>只新增字段</p></div></div><el-table :data="detailSchema"><el-table-column prop="versionNo" label="版本" width="80"><template #default="{ row }">V{{ row.versionNo }}</template></el-table-column><el-table-column prop="tableName" label="表名" /><el-table-column prop="batchId" label="批次" /><el-table-column label="创建时间"><template #default="{ row }">{{ dateTime(row.createdAt) }}</template></el-table-column></el-table>
      </template>
    </el-dialog>

    <el-dialog v-model="runDetailVisible" title="执行日志详情" width="760px">
      <template v-if="runDetail"><div class="summary-grid"><div class="summary-item"><span>状态</span><strong><el-tag :type="statusType(runDetail.status)">{{ runDetail.status }}</el-tag></strong></div><div class="summary-item"><span>同步模式</span><strong>{{ runDetail.syncMode }}</strong></div><div class="summary-item"><span>尝试次数</span><strong>{{ runDetail.attemptCount }}</strong></div><div class="summary-item"><span>读取耗时</span><strong>{{ runDetail.responseMs }} ms<span v-if="runDetail.httpStatus"> · HTTP {{ runDetail.httpStatus }}</span></strong></div></div><div class="section-title"><h2>数据统计</h2><span v-if="runWriteMs != null">写入阶段 {{ number(runWriteMs) }} ms</span></div><div class="summary-grid"><div class="summary-item"><span>拉取</span><strong>{{ runDetail.totalCount }}</strong></div><div class="summary-item"><span>新增</span><strong>{{ runDetail.insertedCount }}</strong></div><div class="summary-item"><span>更新</span><strong>{{ runDetail.updatedCount }}</strong></div><div class="summary-item"><span>跳过</span><strong>{{ runDetail.skippedCount }}</strong></div></div><div class="section-title"><h2>结构变更</h2></div><pre class="code-block">{{ pretty(runDetail.schemaChanges) }}</pre><template v-if="runDetail.errorMessage"><div class="section-title"><h2>异常详情</h2></div><el-alert :title="runDetail.errorMessage" type="error" :closable="false" /><pre v-if="runDetail.errorStack" class="code-block">{{ runDetail.errorStack }}</pre></template></template>
    </el-dialog>

    <el-dialog v-model="passwordDialogVisible" :title="mustChangePassword ? '首次登录必须修改密码' : '修改密码'" width="460px"
               :close-on-click-modal="false" :close-on-press-escape="!mustChangePassword" :show-close="!mustChangePassword">
      <el-form label-position="top" @submit.prevent="submitPasswordChange">
        <el-form-item label="原密码"><el-input v-model="passwordForm.oldPassword" type="password" show-password autocomplete="current-password" /></el-form-item>
        <el-form-item label="新密码"><el-input v-model="passwordForm.newPassword" type="password" show-password autocomplete="new-password" /></el-form-item>
        <el-form-item label="确认新密码"><el-input v-model="passwordForm.confirmPassword" type="password" show-password autocomplete="new-password" @keyup.enter="submitPasswordChange" /></el-form-item>
        <p class="dialog-hint">至少 8 位，且必须同时包含字母和数字。修改成功后当前浏览器自动续用新会话，其他设备需重新登录。</p>
      </el-form>
      <template #footer>
        <el-button v-if="!mustChangePassword" @click="passwordDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="passwordSaving" @click="submitPasswordChange">确认修改</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import RequestEditor from './RequestEditor.vue'
import TaskSchedule from './TaskSchedule.vue'
import { scheduleLabel } from './task-schedule.js'
import { fromParameterRows, parseObject, toParameterRows } from './request-import.js'
import { computed, defineComponent, h, onMounted, reactive, ref, watch } from 'vue'
import { ElButton, ElEmpty, ElMessage, ElMessageBox, ElTable, ElTableColumn } from 'element-plus'
import { api, download, getToken, setToken } from './api'

const DynamicTable = defineComponent({
  props: { rows: { type: Array, default: () => [] } },
  setup(props) { return () => props.rows.length ? h(ElTable, { data: props.rows, stripe: true }, () => Object.keys(props.rows[0]).map(column => h(ElTableColumn, { prop: column, label: column, minWidth: 130, showOverflowTooltip: true }))) : h(ElEmpty, { description: '当前没有数据', imageSize: 64 }) }
})
const FieldTable = defineComponent({
  props: { columns: { type: Object, default: () => ({}) } },
  setup(props) { return () => h(ElTable, { data: Object.entries(props.columns).map(([name, value]) => ({ name, ...value })) }, () => [h(ElTableColumn, { prop: 'name', label: '数据库字段', minWidth: 180 }), h(ElTableColumn, { prop: 'type', label: '逻辑类型', width: 130 }), h(ElTableColumn, { prop: 'length', label: '最大长度', width: 120 })]) }
})

const loginForm = reactive({ username: '', password: '' })
const loginLoading = ref(false)
const user = ref(null)
const initialLogin = ref(null)
async function loadInitialLogin() {
  try {
    const setup = await api('/api/login/setup')
    initialLogin.value = setup.password ? setup : null
  } catch {
    initialLogin.value = null
  }
}
function fillInitialLogin() {
  if (!initialLogin.value) return
  Object.assign(loginForm, initialLogin.value)
}
const mustChangePassword = ref(false)
const passwordDialogVisible = ref(false)
const passwordSaving = ref(false)
const passwordForm = reactive({ oldPassword: '', newPassword: '', confirmPassword: '' })
const page = ref('dashboard')
const loading = ref(false)

const pages = [
  { key: 'dashboard', title: '运行总览', subtitle: '任务、调度与今日入库', group: '监控中心', icon: 'DataAnalysis', permission: 'dashboard' },
  { key: 'runs', title: '执行日志', subtitle: '同步批次与异常详情', group: '监控中心', icon: 'Document', permission: 'logs' },
  { key: 'alerts', title: '异常告警', subtitle: '同步失败与配置风险', group: '监控中心', icon: 'Bell', permission: 'logs' },
  { key: 'tasks', title: '接口任务', subtitle: '请求、解析、入库与调度', group: '接入配置', icon: 'Connection', permission: 'tasks' },
  { key: 'exchange', title: '数据交换', subtitle: '在 MySQL 数据库之间同步表数据', group: '接入配置', icon: 'Switch', permission: 'tasks' },
  { key: 'datasources', title: '数据源管理', subtitle: '目标数据库连接', group: '接入配置', icon: 'Coin', permission: 'datasources' },
  { key: 'data', title: '目标数据', subtitle: '主表、子表与结构版本', group: '数据管理', icon: 'Grid', permission: 'data' },
  { key: 'settings', title: '系统管理', subtitle: '运行状态、账号与审计', group: '系统', icon: 'Setting', permission: 'settings' }
]
const navGroups = computed(() => [...new Set(pages.map(item => item.group))].map(name => ({ name, items: pages.filter(item => item.group === name && can(item.permission)) })).filter(group => group.items.length))
const currentPage = computed(() => pages.find(item => item.key === page.value) || pages[0])
function can(permission) { return !permission || user.value?.permissions?.includes('*') || user.value?.permissions?.includes(permission) }

// 与后端 ManagementController.ADMIN_ONLY_SETTINGS 保持一致
async function resetUserPassword(row) {
  try {
    const { value } = await ElMessageBox.prompt(`为 ${row.username} 设置新密码，该账号下次登录必须再次修改`, '重置密码', {
      confirmButtonText: '确认重置', cancelButtonText: '取消', inputType: 'password',
      inputValidator: input => (input && input.length >= 8 && /[A-Za-z]/.test(input) && /\d/.test(input)) || '至少 8 位且同时包含字母和数字'
    })
    await api('/api/password/reset', { method: 'POST', body: JSON.stringify({ username: row.username, newPassword: value }) })
    ElMessage.success('密码已重置')
    await loadSettings()
  } catch (error) { if (error !== 'cancel' && error !== 'close') handleApiError(error) }
}

const dashboard = reactive({ stats: {}, today: {}, recent: [], alerts: [] })
const successRate = computed(() => dashboard.today.runs ? ((dashboard.today.success || 0) * 100 / dashboard.today.runs).toFixed(1) : '100.0')
const tasks = ref([]), runningTaskIds = ref([]), groups = ref([]), sources = ref([]), runs = ref([]), alerts = ref([])
const taskFilters = reactive({ search: '', status: '' }), runFilters = reactive({ taskId: null, status: '' })
const taskStatuses = ['未执行', '成功', '失败', '待配置主键', '执行中', 'Cron无效']
const dataTaskId = ref(null), dataPreview = reactive({ table: '', items: [], childTables: [] }), schemaVersions = ref([])
const settingsData = reactive({ items: [], users: [], audits: [] })
const runtimeSettings = computed(() => {
  const values = Object.fromEntries(settingsData.items.map(item => [item.settingKey, item.settingValue]))
  return [
    { key: 'scheduler', label: '定时调度', value: values.scheduler_enabled == null ? '—' : values.scheduler_enabled === 'true' ? '已开启' : '已暂停' },
    { key: 'batch', label: '单批写入', value: values.batch_size ? `${number(values.batch_size)} 行` : '—' },
    { key: 'timeout', label: '默认接口超时', value: values.default_timeout_sec ? `${values.default_timeout_sec} 秒` : '—' },
    { key: 'retention', label: '日志保留', value: values.log_retention_days ? `${values.log_retention_days} 天` : '—' },
  ]
})

const taskDialogVisible = ref(false), taskTab = ref('base'), dialogSaving = ref(false)
const suggestedTaskCode = ref('')
const taskIsExchange = computed(() => taskForm.sourceType === 'database')
const taskTabs = computed(() => taskIsExchange.value ? ['base', 'target'] : ['base', 'request', 'target', 'mapping'])
const previousTaskTab = computed(() => taskTabs.value[taskTabs.value.indexOf(taskTab.value) - 1])
const nextTaskTab = computed(() => taskTabs.value[taskTabs.value.indexOf(taskTab.value) + 1])
const exchangeSources = computed(() => sources.value.filter(source => source.dbType === 'mysql' && source.active))
const visibleTasks = computed(() => tasks.value.filter(task => (task.sourceType === 'database') === (page.value === 'exchange')))
const blankTask = () => ({ id: null, name: '', code: '', groupId: null, sourceType: 'http', readDatasourceId: null, readTable: '', url: '', method: 'GET', description: '', enabled: false, authType: 'none', headerRows: [], queryRows: [], bodyText: '{}', requestAuth: {}, tokenBodyText: '{}', datasourceId: null, tableName: '', rootPath: '', fieldRules: [], uniqueKey: '', cronExpr: '0 0/5 * * * ?', retryCount: 2, retryIntervalSec: 5, timeoutSec: 30, sourceLabel: '' })
const taskForm = reactive(blankTask())
const mappingBusy = ref(false), mappingPreview = ref(null)
const mappingCandidates = ref([]), mappingSelection = ref([])

watch(taskForm, () => { mappingPreview.value = null })

function taskPayload() {
  const { headerRows, queryRows, bodyText, requestAuth, tokenBodyText, ...fields } = taskForm
  const auth = { ...requestAuth }
  if (fields.authType === 'token') {
    auth.tokenBody = parseObject(tokenBodyText, '获取 Token 的请求体')
    for (const key of ['headerKey', 'tokenPath', 'expiresInSec']) {
      if (auth[key] === '') delete auth[key]
    }
  }
  if (fields.authType === 'form') {
    for (const key of ['usernameField', 'passwordField']) {
      if (auth[key] === '') delete auth[key]
    }
  }
  return {
    ...fields,
    code: fields.code.trim() || suggestedTaskCode.value,
    headers: fromParameterRows(headerRows, '请求头', true),
    query: fromParameterRows(queryRows, '查询参数'),
    body: parseObject(bodyText, '请求体'),
    auth,
  }
}

async function loadMappingPreview(detectOnly) {
  mappingBusy.value = true
  try {
    const payload = taskPayload()
    if (detectOnly) {
      payload.fieldRules = []
      payload.uniqueKey = ''
    }
    const result = await api('/api/tasks/preview', { method: 'POST', body: JSON.stringify(payload) })
    mappingCandidates.value = Object.entries(result.detectedFields).map(([column, path]) => ({ column, path }))
    if (!detectOnly) mappingPreview.value = result
  } catch (error) {
    ElMessage.error(error.message)
  } finally {
    mappingBusy.value = false
  }
}

function addDetectedFields() {
  const selected = new Set(mappingSelection.value)
  const mapped = new Set(taskForm.fieldRules.map(rule => rule.path))
  for (const item of mappingCandidates.value) {
    if (!selected.has(item.path) || mapped.has(item.path)) continue
    const name = item.column.slice(0, 30)
    let column = /^\p{L}/u.test(name) ? name : `f${name}`.slice(0, 30)
    for (let suffix = 2; taskForm.fieldRules.some(rule => rule.column.toLowerCase() === column); suffix++) {
      const tail = `_${suffix}`
      column = name.slice(0, 29 - tail.length).replace(/^([^\p{L}])/u, 'f$1') + tail
    }
    taskForm.fieldRules.push({ path: item.path, column, type: 'auto' })
  }
  mappingSelection.value = []
}
const sourceDialogVisible = ref(false)
const suggestedSourceCode = ref('')
const blankSource = () => ({ id: null, name: '', code: '', dbType: 'mysql', host: '127.0.0.1', port: 3306, databaseName: '', schemaName: '', serviceName: '', jdbcUrl: '', username: '', password: '', active: true, optionsText: '{\n  "maxConnections": 10,\n  "connectTimeoutMs": 10000\n}' })
const sourceForm = reactive(blankSource())
const databaseTypes = [{ value: 'mysql', label: 'MySQL' }, { value: 'postgres', label: 'PostgreSQL' }, { value: 'sqlserver', label: 'SQL Server' }, { value: 'oracle', label: 'Oracle' }]
const taskDetailVisible = ref(false), detailTask = ref(null), detailSchema = ref([]), testResult = ref(null), testingTask = ref(false)
const runDetailVisible = ref(false), runDetail = ref(null)
const runWriteMs = computed(() => {
  try { return JSON.parse(runDetail.value?.detailJson || '{}')?.writeMs }
  catch { return undefined }
})

function openPasswordDialog() { Object.assign(passwordForm, { oldPassword: '', newPassword: '', confirmPassword: '' }); passwordDialogVisible.value = true }
async function submitPasswordChange() {
  if (!passwordForm.oldPassword || !passwordForm.newPassword) { ElMessage.warning('请填写原密码与新密码'); return }
  if (passwordForm.newPassword !== passwordForm.confirmPassword) { ElMessage.warning('两次输入的新密码不一致'); return }
  passwordSaving.value = true
  try {
    const result = await api('/api/password/change', { method: 'POST', body: JSON.stringify({ oldPassword: passwordForm.oldPassword, newPassword: passwordForm.newPassword }) })
    if (result.token) setToken(result.token)
    if (result.user) user.value = result.user
    mustChangePassword.value = false
    passwordDialogVisible.value = false
    Object.assign(passwordForm, { oldPassword: '', newPassword: '', confirmPassword: '' })
    ElMessage.success('密码已修改')
    await selectPage('dashboard')
  } catch (error) { ElMessage.error(error.message) } finally { passwordSaving.value = false }
}
function handleApiError(error) {
  if (error.status === 401) { logout(); return }
  if (error.code === 'MUST_CHANGE_PASSWORD') { mustChangePassword.value = true; openPasswordDialog(); return }
  ElMessage.error(error.message)
}
async function login() { loginLoading.value = true; try { const result = await api('/api/login', { method: 'POST', body: JSON.stringify(loginForm) }); setToken(result.token); user.value = result.user; mustChangePassword.value = !!result.mustChangePassword; loginForm.password = ''; if (mustChangePassword.value) { ElMessage.warning('首次登录请先修改初始密码'); openPasswordDialog() } else { await selectPage('dashboard') } } catch (error) { ElMessage.error(error.message) } finally { loginLoading.value = false } }
async function logout() { try { await api('/api/logout', { method: 'POST' }) } catch {} setToken(''); user.value = null; mustChangePassword.value = false; passwordDialogVisible.value = false; await loadInitialLogin() }
async function restore() { if (!getToken()) return; try { const session = (await api('/api/session')).user; user.value = session; mustChangePassword.value = !!session.mustChangePassword; if (mustChangePassword.value) openPasswordDialog(); else await selectPage('dashboard') } catch { setToken('') } }
async function selectPage(target) { const meta = pages.find(item => item.key === target); if (!meta || !can(meta.permission)) target = 'dashboard'; page.value = target; await refreshPage() }
async function refreshPage() { loading.value = true; try { if (page.value === 'dashboard') await loadDashboard(); else if (['tasks', 'exchange'].includes(page.value)) await loadTasks(); else if (page.value === 'datasources') await loadSources(); else if (page.value === 'runs') { await loadTaskOptions(); await loadRuns() } else if (page.value === 'data') { await loadTaskOptions(); if (!dataTaskId.value) dataTaskId.value = tasks.value[0]?.id; await loadData() } else if (page.value === 'alerts') await loadAlerts(); else if (page.value === 'settings') await loadSettings() } catch (error) { handleApiError(error) } finally { loading.value = false } }
async function loadDashboard() { Object.assign(dashboard, await api('/api/dashboard')) }
async function loadTaskOptions() { const result = await api('/api/tasks'); tasks.value = result.items; runningTaskIds.value = result.runningTaskIds || [] }
async function loadTasks() { const query = new URLSearchParams(taskFilters); const [taskResult, sourceResult, groupResult] = await Promise.all([api(`/api/tasks?${query}`), api('/api/datasources'), api('/api/groups')]); tasks.value = taskResult.items; runningTaskIds.value = taskResult.runningTaskIds || []; sources.value = sourceResult.items; groups.value = groupResult.items }
async function loadSources() { sources.value = (await api('/api/datasources')).items }
async function loadRuns() { const query = new URLSearchParams(); if (runFilters.taskId) query.set('taskId', runFilters.taskId); if (runFilters.status) query.set('status', runFilters.status); runs.value = (await api(`/api/runs?${query}`)).items }
async function loadData() {
  const taskId = dataTaskId.value
  Object.assign(dataPreview, { table: '', items: [], childTables: [] })
  schemaVersions.value = []
  if (!taskId) return
  const [data, schema] = await Promise.all([
    api(`/api/tasks/${taskId}/data?limit=100`),
    api(`/api/tasks/${taskId}/schema`),
  ])
  if (taskId !== dataTaskId.value) return
  Object.assign(dataPreview, data)
  schemaVersions.value = schema.items
}
async function loadAlerts() { alerts.value = (await api('/api/alerts')).items }
async function loadSettings() { Object.assign(settingsData, await api('/api/settings')) }

async function openTaskDialog(row, initialTab = 'base') { try { if (!sources.value.length) await loadSources(); if (!groups.value.length) groups.value = (await api('/api/groups')).items; const detail = row ? (await api(`/api/tasks/${row.id}`)).item : null; Object.assign(taskForm, blankTask(), detail || {}, { id: detail?.id || null, sourceType: detail?.sourceType || (page.value === 'exchange' ? 'database' : 'http'), headerRows: toParameterRows(detail?.headers || {}), queryRows: toParameterRows(detail?.query || {}), bodyText: pretty(detail?.body || {}), requestAuth: { ...detail?.auth }, tokenBodyText: pretty(detail?.auth?.tokenBody || {}), datasourceId: detail?.datasourceId || (page.value === 'exchange' ? exchangeSources.value[0]?.id : sources.value.find(source => source.active)?.id) || null }); suggestedTaskCode.value = detail?.code || suggestedCode('task'); mappingCandidates.value = []; mappingSelection.value = []; mappingPreview.value = null; taskTab.value = initialTab; taskDialogVisible.value = true } catch (error) { handleApiError(error) } }
async function saveTask() {
  const missing = !taskForm.name.trim() ? ['base', '请输入任务名称']
    : taskIsExchange.value && (!taskForm.readDatasourceId || !taskForm.readTable.trim() || !taskForm.uniqueKey.trim())
      ? ['target', '请选择读取数据源并填写源表和唯一键']
    : !taskIsExchange.value && !taskForm.url.trim() ? ['request', '请填写接口地址或粘贴文档']
    : !taskForm.datasourceId ? ['target', '请选择写入数据源'] : null
  if (missing) {
    taskTab.value = missing[0]
    ElMessage.warning(missing[1])
    return
  }
  dialogSaving.value = true; try { const payload = taskPayload(); const path = taskForm.id ? `/api/tasks/${taskForm.id}` : '/api/tasks'; await api(path, { method: taskForm.id ? 'PUT' : 'POST', body: JSON.stringify(payload) }); ElMessage.success('任务配置已保存'); taskDialogVisible.value = false; await loadTasks() } catch (error) { ElMessage.error(error.message) } finally { dialogSaving.value = false } }
async function createTaskFromDashboard() {
  await selectPage('tasks')
  await openTaskDialog()
}
async function viewTaskRuns(id) {
  runFilters.taskId = id
  runFilters.status = ''
  await selectPage('runs')
}
const executingTaskIds = reactive(new Set())
function taskRunning(id) { return executingTaskIds.has(id) || runningTaskIds.value.includes(id) }

async function toggleTask(row) { try { await api(`/api/tasks/${row.id}/toggle`, { method: 'PATCH', body: JSON.stringify({ enabled: !row.enabled }) }); ElMessage.success('调度状态已更新'); await loadTasks() } catch (error) { ElMessage.error(error.message) } }
async function executeTask(row) {
  if (taskRunning(row.id)) return
  executingTaskIds.add(row.id)
  try {
    ElMessage.info('任务已开始执行')
    const result = await api(`/api/tasks/${row.id}/run`, { method: 'POST', body: '{}' })
    ElMessage.success(`执行${result.item.status}：新增 ${result.item.insertedCount}，更新 ${result.item.updatedCount}`)
    taskDetailVisible.value = false
    if (can('logs')) await viewTaskRuns(row.id)
    else await refreshPage()
  } catch (error) {
    handleApiError(error)
    await refreshPage()
  } finally {
    executingTaskIds.delete(row.id)
  }
}
async function showTaskDetail(id) { try { const [detail, schema] = await Promise.all([api(`/api/tasks/${id}`), api(`/api/tasks/${id}/schema`)]); detailTask.value = detail.item; detailSchema.value = schema.items; testResult.value = null; taskDetailVisible.value = true } catch (error) { ElMessage.error(error.message) } }
async function testTask(id) { testingTask.value = true; try { testResult.value = await api(`/api/tasks/${id}/test`, { method: 'POST', body: '{}' }) } catch (error) { ElMessage.error(error.message) } finally { testingTask.value = false } }
async function fullRefresh(task) { try { await ElMessageBox.prompt('输入 FULL REFRESH 确认', '强制全量重刷', { confirmButtonText: '确认重刷', cancelButtonText: '取消', inputValidator: value => value === 'FULL REFRESH' || '确认文本不正确' }).then(async ({ value }) => api(`/api/tasks/${task.id}/full-refresh`, { method: 'POST', body: JSON.stringify({ confirmText: value }) })); ElMessage.success('全量重刷已完成'); taskDetailVisible.value = false; await selectPage('runs') } catch (error) { if (error !== 'cancel' && error !== 'close') ElMessage.error(error.message || error) } }
async function viewTaskData(id) { taskDetailVisible.value = false; dataTaskId.value = id; await selectPage('data') }

function suggestedCode(prefix) { return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}` }
function openSourceDialog(row) { suggestedSourceCode.value = row?.code || suggestedCode('source'); Object.assign(sourceForm, blankSource(), row || {}, { id: row?.id || null, password: '', optionsText: pretty(row?.options || { maxConnections: 10, connectTimeoutMs: 10000 }) }); sourceDialogVisible.value = true }
async function saveSource() { dialogSaving.value = true; try { const payload = { ...sourceForm, code: sourceForm.code.trim() || suggestedSourceCode.value, options: parseObject(sourceForm.optionsText, '连接选项') }; await api(sourceForm.id ? `/api/datasources/${sourceForm.id}` : '/api/datasources', { method: sourceForm.id ? 'PUT' : 'POST', body: JSON.stringify(payload) }); ElMessage.success('数据源配置已保存'); sourceDialogVisible.value = false; await loadSources() } catch (error) { ElMessage.error(error.message) } finally { dialogSaving.value = false } }
async function testSource(row) { try { const result = await api(`/api/datasources/${row.id}/test`, { method: 'POST', body: '{}' }); ElMessage.success(`连接成功，${result.durationMs}ms`); await loadSources() } catch (error) { ElMessage.error(error.message); await loadSources() } }
async function showRunDetail(id) { try { runDetail.value = (await api(`/api/runs/${id}`)).item; runDetailVisible.value = true } catch (error) { ElMessage.error(error.message) } }
async function resolveAlert(row) { try { await api(`/api/alerts/${row.id}/resolve`, { method: 'PATCH', body: '{}' }); ElMessage.success('告警已处理'); await loadAlerts() } catch (error) { ElMessage.error(error.message) } }
async function exportRuns() { try { await download('/api/export/runs', 'execution-runs.csv'); ElMessage.success('执行日志已导出') } catch (error) { ElMessage.error(error.message) } }

function number(value) { return Number(value || 0).toLocaleString('zh-CN') }
function dateTime(value) { if (!value) return '-'; const date = new Date(value); if (Number.isNaN(date.getTime())) return String(value).replace('T', ' ').slice(0, 19); return date.toLocaleString('zh-CN', { hour12: false }).replaceAll('/', '-') }
function statusType(status) { if (status === '成功') return 'success'; if (['失败', 'Cron无效'].includes(status)) return 'danger'; if (['待配置主键', '部分成功'].includes(status)) return 'warning'; if (status === '执行中') return 'primary'; return 'info' }
function pretty(value) { return JSON.stringify(value ?? {}, null, 2) }
function dbLabel(type) { return databaseTypes.find(item => item.value === type)?.label || type }
function sourceTarget(row) { return row.jdbcUrl || `${row.host}:${row.port || ''} / ${row.databaseName || row.serviceName || ''}` }

onMounted(() => { restore(); loadInitialLogin() })
</script>
