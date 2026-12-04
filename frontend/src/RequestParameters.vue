<template>
  <section class="request-parameters">
    <div class="request-section-title">
      <h3>{{ title }}</h3>
      <el-button size="small" plain @click="rows.push({ key: '', value: '' })">添加一行</el-button>
    </div>
    <p v-if="!rows.length" class="field-note">{{ empty }}</p>
    <div v-for="(row, index) in rows" :key="index" class="request-parameter-row">
      <el-input v-model="row.key" :placeholder="keyPlaceholder" :aria-label="`${title}名称 ${index + 1}`" />
      <el-input :model-value="displayValue(row.value)"
                :type="isSensitive(row.key) ? 'password' : 'text'" :show-password="isSensitive(row.key)"
                placeholder="参数值" :aria-label="`${title}值 ${index + 1}`"
                @update:model-value="value => row.value = value" />
      <el-button text type="danger" :aria-label="`移除${title}第 ${index + 1} 行`" @click="rows.splice(index, 1)">移除</el-button>
    </div>
  </section>
</template>

<script setup>
defineProps({ title: String, keyPlaceholder: String, empty: String })
const rows = defineModel({ type: Array, required: true })

const isSensitive = key => /authorization|password|secret|cookie|token|api[-_]?key|signature/i.test(key)
const displayValue = value => typeof value === 'string' ? value : JSON.stringify(value)
</script>
