export const scheduleOptions = [
  { value: 'manual', label: '仅手动执行' },
  { value: 'interval', label: '每隔几分钟' },
  { value: 'hourly', label: '每小时' },
  { value: 'daily', label: '每天' },
  { value: 'weekly', label: '每周' },
  { value: 'monthly', label: '每月' },
  { value: 'custom', label: '自定义 Cron' },
]

export const weekdays = [
  { value: 2, label: '周一' }, { value: 3, label: '周二' }, { value: 4, label: '周三' },
  { value: 5, label: '周四' }, { value: 6, label: '周五' }, { value: 7, label: '周六' }, { value: 1, label: '周日' },
]

export const minuteIntervals = [1, 5, 10, 15, 20, 30]
const two = value => String(value).padStart(2, '0')

export function readSchedule(expression = '') {
  const fields = String(expression || '').trim().toUpperCase().split(/\s+/)
  if (fields.length === 6 && fields[0] === '0' && fields[4] === '*') {
    const [, minute, hour, day, , week] = fields
    const interval = /^0\/(\d+)$/.exec(minute)
    if (hour === '*' && day === '*' && week === '?') {
      if (minute === '*') return { mode: 'interval', interval: 1 }
      if (interval && minuteIntervals.includes(Number(interval[1]))) return { mode: 'interval', interval: Number(interval[1]) }
    }
    const min = /^\d{1,2}$/.test(minute) ? Number(minute) : -1
    if (min >= 0 && min < 60) {
      if (['*', '0/1'].includes(hour) && day === '*' && week === '?') return { mode: 'hourly', minute: min }
      const hr = /^\d{1,2}$/.test(hour) ? Number(hour) : -1
      if (hr >= 0 && hr < 24) {
        const time = `${two(hr)}:${two(min)}`
        if (day === '*' && week === '?') return { mode: 'daily', time }
        const weekdayNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
        const weekday = /^\d$/.test(week) ? Number(week) : weekdayNames.indexOf(week) + 1
        if (day === '?' && weekday >= 1 && weekday <= 7) return { mode: 'weekly', weekday, time }
        const date = /^\d{1,2}$/.test(day) ? Number(day) : 0
        if (week === '?' && date >= 1 && date <= 31) return { mode: 'monthly', date, time }
      }
    }
  }
  return { mode: 'custom' }
}

export function makeCron(schedule) {
  const [hour, minute] = (schedule.time || '02:00').split(':').map(Number)
  switch (schedule.mode) {
    case 'interval': return `0 0/${schedule.interval ?? 5} * * * ?`
    case 'hourly': return `0 ${schedule.minute ?? 0} * * * ?`
    case 'daily': return `0 ${minute} ${hour} * * ?`
    case 'weekly': return `0 ${minute} ${hour} ? * ${schedule.weekday ?? 2}`
    case 'monthly': return `0 ${minute} ${hour} ${schedule.date ?? 1} * ?`
    default: return ''
  }
}

export function scheduleLabel(task) {
  if (!task.enabled) return '仅手动执行'
  const rule = readSchedule(task.cronExpr)
  switch (rule.mode) {
    case 'interval': return `每隔 ${rule.interval} 分钟`
    case 'hourly': return rule.minute === 0 ? '每小时整点' : `每小时第 ${rule.minute} 分钟`
    case 'daily': return `每天 ${rule.time}`
    case 'weekly': return `每周 · ${weekdays.find(day => day.value === rule.weekday)?.label} ${rule.time}`
    case 'monthly': return `每月 ${rule.date} 日 ${rule.time}`
    default: return '自定义调度'
  }
}
