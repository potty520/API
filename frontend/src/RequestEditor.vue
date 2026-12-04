<template>
  <div class="request-editor">
    <section class="request-import">
      <div class="request-section-title">
        <div>
          <h3>从接口文档导入</h3>
          <p class="field-note">支持 OpenAPI / Swagger JSON、cURL、请求示例和接口地址。</p>
        </div>
        <el-button :type="importOpen ? 'default' : 'primary'" plain @click="importOpen = !importOpen">
          {{ importOpen ? '收起' : '粘贴文档' }}
        </el-button>
      </div>
      <div v-if="importOpen" class="request-import-content">
        <el-input v-model="documentText" type="textarea" :rows="5" aria-label="接口文档"
                  placeholder="例如：GET https://api.example.com/items?page=1" />
        <el-button @click="identify">识别接口</el-button>
        <el-alert v-if="importError" :title="importError" type="error" :closable="false" />
        <template v-if="requests.length">
          <el-select v-if="requests.length > 1" v-model="selectedIndex" aria-label="选择要导入的接口">
            <el-option v-for="(item, index) in requests" :key="index" :label="item.label" :value="index" />
          </el-select>
          <div class="request-import-review">
            <strong>{{ selected.method }}</strong> <code>{{ selected.url }}</code>
            <p>{{ Object.keys(selected.headers).length }} 个请求头 · {{ Object.keys(selected.query).length }} 个查询参数 · {{ Object.keys(selected.body).length }} 个请求体字段</p>
            <ul v-if="selected.warnings.length">
              <li v-for="(warning, index) in selected.warnings" :key="index">{{ warning }}</li>
            </ul>
          </div>
          <el-button type="primary" @click="applyImport">{{ hasRequestSettings ? '替换当前请求配置' : '应用到表单' }}</el-button>
        </template>
      </div>
    </section>

    <el-form class="request-endpoint" label-position="top">
      <el-form-item label="请求方式">
        <el-select v-model="task.method"><el-option label="GET" value="GET" /><el-option label="POST" value="POST" /></el-select>
      </el-form-item>
      <el-form-item label="接口地址">
        <el-input v-model="task.url" placeholder="https://api.example.com/items" />
      </el-form-item>
    </el-form>

    <request-parameters v-model="task.queryRows" title="查询参数" key-placeholder="例如 page"
                        empty="添加会附加到接口地址的参数，例如 page 或 limit。" />
    <request-parameters v-model="task.headerRows" title="请求头" key-placeholder="例如 Accept"
                        empty="接口要求自定义请求头时添加。" />

    <details v-if="task.method === 'POST' || task.authType === 'form'" class="request-details" :open="hasBody">
      <summary>{{ task.authType === 'form' ? '额外表单字段' : '请求体（JSON）' }}</summary>
      <el-input v-model="task.bodyText" type="textarea" :rows="4" aria-label="请求体 JSON" placeholder="{}" />
    </details>

    <section class="request-auth">
      <div class="request-section-title"><h3>接口认证</h3></div>
      <el-form label-position="top">
        <el-form-item label="认证方式">
          <el-select v-model="task.authType">
            <el-option label="无需认证" value="none" />
            <el-option label="Basic（账号密码）" value="basic" />
            <el-option label="表单账号密码" value="form" />
            <el-option label="Token" value="token" />
          </el-select>
        </el-form-item>
        <div v-if="['basic', 'form'].includes(task.authType)" class="dialog-grid">
          <el-form-item label="账号"><el-input v-model="task.requestAuth.username" autocomplete="off" /></el-form-item>
          <el-form-item label="密码"><el-input v-model="task.requestAuth.password" type="password" show-password autocomplete="new-password" /></el-form-item>
          <template v-if="task.authType === 'form'">
            <el-form-item label="账号字段"><el-input v-model="task.requestAuth.usernameField" placeholder="username" /></el-form-item>
            <el-form-item label="密码字段"><el-input v-model="task.requestAuth.passwordField" placeholder="password" /></el-form-item>
          </template>
        </div>
        <template v-if="task.authType === 'token'">
          <el-form-item label="固定 Token"><el-input v-model="task.requestAuth.fixedToken" type="password" show-password autocomplete="new-password" /></el-form-item>
          <div class="dialog-grid">
            <el-form-item label="请求头名称"><el-input v-model="task.requestAuth.headerKey" placeholder="Authorization" /></el-form-item>
            <el-form-item label="Token 前缀"><el-input v-model="task.requestAuth.prefix" placeholder="Bearer（含空格）" /></el-form-item>
          </div>
          <details class="request-details" :open="Boolean(task.requestAuth.tokenUrl)">
            <summary>自动获取 Token</summary>
            <el-form-item label="获取 Token 的接口"><el-input v-model="task.requestAuth.tokenUrl" /></el-form-item>
            <div class="dialog-grid">
              <el-form-item label="响应中的 Token 路径"><el-input v-model="task.requestAuth.tokenPath" placeholder="access_token" /></el-form-item>
              <el-form-item label="Token 有效期（秒）"><el-input v-model="task.requestAuth.expiresInSec" placeholder="3600" /></el-form-item>
            </div>
            <el-form-item label="获取 Token 的请求体 JSON"><el-input v-model="task.tokenBodyText" type="textarea" :rows="3" /></el-form-item>
          </details>
        </template>
      </el-form>
    </section>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import RequestParameters from './RequestParameters.vue'
import { parseRequestDocument, toParameterRows } from './request-import.js'

const { task } = defineProps({ task: { type: Object, required: true } })
const importOpen = ref(false)
const documentText = ref('')
const importError = ref('')
const requests = ref([])
const selectedIndex = ref(0)
const selected = computed(() => requests.value[selectedIndex.value])
const hasBody = computed(() => !['', '{}'].includes(task.bodyText.replace(/\s/g, '')))
const hasRequestSettings = computed(() => task.headerRows.length || task.queryRows.length || hasBody.value || task.authType !== 'none' || task.id)
watch(documentText, () => { requests.value = []; importError.value = '' })

function identify() {
  requests.value = []
  selectedIndex.value = 0
  importError.value = ''
  try { requests.value = parseRequestDocument(documentText.value) }
  catch (error) { importError.value = error.message }
}

function applyImport() {
  const request = selected.value
  if (!request) return
  Object.assign(task, {
    method: request.method,
    url: request.url,
    headerRows: toParameterRows(request.headers),
    queryRows: toParameterRows(request.query),
    bodyText: JSON.stringify(request.body, null, 2),
    authType: request.authType,
    requestAuth: { ...request.auth },
    tokenBodyText: '{}',
  })
  const warnings = request.warnings.length
  documentText.value = ''
  importOpen.value = false
  if (warnings) ElMessage.info('已填入请求配置，请核对未填写的参数和认证')
  else ElMessage.success('已填入请求配置')
}
</script>
