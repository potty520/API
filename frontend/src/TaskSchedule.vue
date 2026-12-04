<template>
  <section class="schedule-editor">
    <el-form-item label="执行方式">
      <el-select :model-value="mode" aria-label="执行方式" @change="changeMode">
        <el-option v-for="option in scheduleOptions" :key="option.value" :label="option.label" :value="option.value" />
      </el-select>
    </el-form-item>
    <div v-if="mode !== 'manual'" class="schedule-options">
      <el-form-item v-if="mode === 'interval'" label="间隔">
        <el-select :model-value="rule.interval" @change="value => update({ interval: value })">
          <el-option v-for="minutes in minuteIntervals" :key="minutes" :label="`${minutes} 分钟`" :value="minutes" />
        </el-select>
      </el-form-item>
      <el-form-item v-if="mode === 'hourly'" label="每小时第几分钟">
        <el-select :model-value="rule.minute" filterable @change="value => update({ minute: value })">
          <el-option v-for="minute in minutesInHour" :key="minute" :label="minute === 0 ? '整点' : `第 ${minute} 分钟`" :value="minute" />
        </el-select>
      </el-form-item>
      <el-form-item v-if="mode === 'weekly'" label="星期">
        <el-select :model-value="rule.weekday" @change="value => update({ weekday: value })">
          <el-option v-for="day in weekdays" :key="day.value" :label="day.label" :value="day.value" />
        </el-select>
      </el-form-item>
      <el-form-item v-if="mode === 'monthly'" label="日期">
        <el-select :model-value="rule.date" filterable @change="value => update({ date: value })">
          <el-option v-for="day in monthDates" :key="day" :label="`${day} 日`" :value="day" />
        </el-select>
      </el-form-item>
      <el-form-item v-if="['daily', 'weekly', 'monthly'].includes(mode)" label="执行时间">
        <el-time-picker :model-value="rule.time" format="HH:mm" value-format="HH:mm"
                        :clearable="false" placeholder="选择时间" @change="value => value && update({ time: value })" />
      </el-form-item>
      <el-form-item v-if="mode === 'custom'" label="Quartz Cron" class="schedule-custom">
        <el-input v-model="task.cronExpr" placeholder="例如 0 30 2 * * ?" />
      </el-form-item>
    </div>
    <p v-if="mode === 'manual'" class="field-note">保存后可在任务列表里立即执行。</p>
    <template v-else>
      <div class="schedule-preview">
        <span class="field-note">按北京时间执行<span v-if="mode === 'monthly' && rule.date > 28">，没有该日期的月份会跳过</span></span>
        <el-button text type="primary" :loading="checking" @click="checkSchedule">查看下次执行</el-button>
      </div>
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
      <ol v-else-if="nextRuns.length" class="schedule-times">
        <li v-for="time in nextRuns" :key="time">{{ time.replace('T', ' ') }}</li>
      </ol>
      <p v-else-if="checked" class="field-note">这个计划没有未来的执行时间。</p>
    </template>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { api } from './api.js'
import { makeCron, minuteIntervals, readSchedule, scheduleOptions, weekdays } from './task-schedule.js'

const { task } = defineProps({ task: { type: Object, required: true } })
const useCustom = ref(false)
const rule = computed(() => readSchedule(task.cronExpr))
const mode = computed(() => task.enabled ? useCustom.value ? 'custom' : rule.value.mode : 'manual')
const minutesInHour = Array.from({ length: 60 }, (_, minute) => minute)
const monthDates = Array.from({ length: 31 }, (_, index) => index + 1)
const nextRuns = ref([])
const checked = ref(false)
const checking = ref(false)
const error = ref('')

watch([() => task.cronExpr, () => task.enabled], () => {
  nextRuns.value = []
  checked.value = false
  error.value = ''
})

function changeMode(value) {
  task.enabled = value !== 'manual'
  useCustom.value = value === 'custom'
  if (task.enabled && value !== 'custom' && rule.value.mode !== value) {
    task.cronExpr = makeCron({ mode: value })
  }
}

function update(changes) {
  task.cronExpr = makeCron({ ...rule.value, ...changes })
}

async function checkSchedule() {
  const expression = task.cronExpr
  checking.value = true
  nextRuns.value = []
  checked.value = false
  error.value = ''
  try {
    const result = await api('/api/cron/validate', { method: 'POST', body: JSON.stringify({ expression }) })
    if (expression === task.cronExpr && task.enabled) {
      nextRuns.value = result.nextRuns
      checked.value = true
    }
  } catch (failure) {
    if (expression === task.cronExpr && task.enabled) error.value = failure.message || '请检查 Cron 表达式'
  } finally {
    checking.value = false
  }
}
</script>
