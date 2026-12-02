/**
 * 重排引擎离线核验：
 *   npm run replan:verify
 * 用 esbuild 把本脚本与 src/domain 打包后由 Node 执行，不依赖浏览器。
 * 校验内容：两个停用事件的完整计划、每一步“目标槽已腾空 + 几何安全”、
 * 终态与目标一致，以及合成的依赖环必须通过借用周转空位破环。
 */
import { seedRecords } from '../src/domain/records'
import { incidentPresets } from '../src/domain/incidents'
import { defaultSession, planReplan, stallRectAt, type ReplanPlan } from '../src/domain/replan'
import type { IncidentPreset } from '../src/domain/replan'

let failures = 0
function assert(condition: boolean, message: string) {
  if (condition) {
    console.log('  ✓ ' + message)
  } else {
    failures += 1
    console.error('  ✗ ' + message)
  }
}

function verifyLegality(preset: IncidentPreset, plan: ReplanPlan, items: typeof seedRecords = seedRecords) {
  const slotById = new Map(preset.slots.map(slot => [slot.id, slot]))
  const dims = new Map(items.filter(item => item.values.kind === '摊位').map(item => [
    item.id,
    { width: Number(item.values.width), depth: Number(item.values.depth), height: Number(item.values.height), name: item.name },
  ]))
  const state: Record<string, string> = { ...preset.current, ...defaultSession(preset).current }
  for (const step of plan.steps) {
    const occupant = Object.entries(state).find(([stallId, slotId]) => slotId === step.toSlotId && stallId !== step.stallId)
    assert(!occupant, `第 ${step.seq} 步 ${step.stallId} 搬入 ${step.toSlotId} 时目标槽已被 ${occupant?.[0] ?? ''} 腾空`)
    const stall = dims.get(step.stallId)
    const slot = slotById.get(step.toSlotId)
    if (!stall || !slot) { assert(false, `第 ${step.seq} 步缺少摊位或槽位数据`); continue }
    const rect = stallRectAt({ id: step.stallId, ...stall }, slot)
    const zoneHit = preset.zones.some(zone => rect.west < zone.east && rect.east > zone.west && rect.south < zone.north && rect.north > zone.south)
    assert(!zoneHit, `第 ${step.seq} 步 ${step.stallId} 在 ${step.toSlotId} 不压禁占区`)
    for (const [otherId, otherSlotId] of Object.entries(state)) {
      if (otherId === step.stallId) continue
      const other = dims.get(otherId)
      const otherSlot = slotById.get(otherSlotId)
      if (!other || !otherSlot) continue
      const otherRect = stallRectAt({ id: otherId, ...other }, otherSlot)
      const overlap = rect.west < otherRect.east && rect.east > otherRect.west && rect.south < otherRect.north && rect.north > otherRect.south
      assert(!overlap, `第 ${step.seq} 步 ${step.stallId}@${step.toSlotId} 与在摊 ${otherId}@${otherSlotId} 矩形不交叠`)
    }
    state[step.stallId] = step.toSlotId
  }
  for (const row of plan.rows) {
    assert(state[row.stallId] === row.goalSlotId, `${row.stallId} 执行结束后位于目标槽 ${row.goalSlotId}`)
  }
}

function printSheet(preset: IncidentPreset, plan: ReplanPlan) {
  console.log('\n' + '='.repeat(78))
  console.log(`${preset.id}｜${preset.name}｜停用时刻 ${preset.outageAt}`)
  console.log('-'.repeat(78))
  console.log(plan.headline)
  console.log(plan.summary)
  console.log('\n[原单核对]')
  for (const verdict of plan.verdicts) {
    console.log(`  ${verdict.status.padEnd(9)} ${verdict.stallId} ${verdict.fromSlotId}->${verdict.toSlotId} ` +
      `${verdict.minutes}/${verdict.targetMinutes} 分钟｜${verdict.reason}`)
  }
  console.log('\n[挪位顺序]')
  if (!plan.steps.length) console.log('  （无需挪位）')
  for (const step of plan.steps) {
    console.log(`  #${String(step.seq).padStart(2)} [${step.phase.padEnd(12)}] ${step.stallId} ${step.stallName}: ` +
      `${step.fromSlotId} ${step.fromCoords} -> ${step.toSlotId} ${step.toCoords}${step.turnover ? '（借用周转空位）' : ''}`)
  }
  console.log('\n[先停原地] ' + (plan.holds.length ? plan.holds.map(h => `${h.stallId}(${h.slotLabel})`).join('、') : '无'))
  for (const hold of plan.holds) console.log(`  - ${hold.stallId} ${hold.stallName}：${hold.reason}`)
  console.log('\n[周转空位登记]')
  for (const info of plan.turnover) {
    console.log(`  ${info.slot.id} ${info.slot.label} ${info.slot.east},${info.slot.north}：${info.used ? `第 ${info.stepSeqs.join('/')} 步借用` : '登记备用'}`)
  }
  console.log('\n[目标遮阴]')
  for (const row of plan.rows) {
    console.log(`  ${row.stallId} ${row.stallName.padEnd(8)} -> ${row.goalSlotId}(${row.goalLabel}) ${String(row.minutes).padStart(4)}/${row.targetMinutes} 分钟 [${row.outcome}]`)
  }
}

// ---- 两个内置事件 ----
for (const preset of incidentPresets) {
  const session = defaultSession(preset)
  const plan = planReplan(seedRecords, preset, session)
  printSheet(preset, plan)
  console.log(`\n[核验 ${preset.id}] status=${plan.status} passing=${plan.counts.passing}/${plan.counts.stalls} steps=${plan.counts.moves} holds=${plan.counts.holds} confirm=${plan.counts.confirm} void=${plan.counts.void} turnoverUsed=${plan.counts.turnoverUsed}/${plan.counts.turnoverSlots}`)
  verifyLegality(preset, plan)
  assert(plan.turnover.length === 2, `${preset.id} 两个借用周转空位都写进了布置单`)
  assert(plan.verdicts.some(v => v.status === 'done'), `${preset.id} 含已完成换位并按实到位置核算`)
}

const late = incidentPresets[0]
const latePlan = planReplan(seedRecords, late, defaultSession(late))
assert(latePlan.status === 'partial', '晚场事件在单篷下部分通行并标出原地待停摊位')
assert(latePlan.holds.length >= 1, '晚场事件至少有一个摊位被标明先停原地')
assert(latePlan.verdicts.filter(v => v.status === 'void').length >= 4, '晚场原东移安排多数受 C02 停用影响立即失效')

const noon = incidentPresets[1]
const noonPlan = planReplan(seedRecords, noon, defaultSession(noon))
assert(noonPlan.status === 'feasible', '午间事件存在走得通的完整顺序')
assert(noonPlan.counts.passing === 6, '午间事件六摊重排后全部达到原目标')
assert(noonPlan.steps.filter(s => s.phase === 'confirm').length === 2, '午间事件两条仍安全的原单换位被确认为首批步骤')
assert(noonPlan.steps.length === 5, '午间事件恰好 5 个换位步骤（T01 已在实到达标位）')

// ---- 现场位置变化后按最新位置重算 ----
const movedSession = defaultSession(noon)
movedSession.current = { ...movedSession.current, T05: 'Q01' }
const movedPlan = planReplan(seedRecords, noon, movedSession)
verifyLegality(noon, movedPlan)
assert(movedPlan !== noonPlan, '现场位置改变后重算结果刷新')

// 两个棚面都停用：无剩余棚面，全部摊位只能先停原地
const allOffSession = defaultSession(late)
allOffSession.disabledShelterIds = ['C01', 'C02']
const allOffPlan = planReplan(seedRecords, late, allOffSession)
assert(allOffPlan.status === 'infeasible', '双篷停用且无替代投影时判定无可行顺序')
assert(allOffPlan.holds.length === 6, '双篷停用页面标明全部六摊先停原地')

// ---- 合成依赖环：必须经借用周转空位破环 ----
const cycleItems = [
  { id: 'K1', name: '大棚', group: '棚面', values: { kind: '棚面', east: 0, north: 0, width: 12, depth: 12, height: 3 }, note: '' },
  { id: 'A', name: '甲摊', group: '演练', values: { kind: '摊位', east: 0, north: 0, width: 1.6, depth: 1.2, height: 0.8 }, note: '' },
  { id: 'B', name: '乙摊', group: '演练', values: { kind: '摊位', east: 3, north: 0, width: 1.6, depth: 1.2, height: 0.8 }, note: '' },
  { id: 'C', name: '丙摊', group: '演练', values: { kind: '摊位', east: 6, north: 0, width: 1.6, depth: 1.2, height: 0.8 }, note: '' },
] as unknown as typeof seedRecords
const cyclePreset: IncidentPreset = {
  id: 'CYCLE-TEST', name: '合成环', story: '', outageAt: '12:00',
  stallIds: ['A', 'B', 'C'], disabledShelterIds: [],
  target: { latitude: 30, day: 172, start: 10, end: 14, minCover: 60, required: 60 },
  zones: [],
  slots: [
    { id: 'S1', label: '槽1', east: 0, north: 0, kind: 'sheet' },
    { id: 'S2', label: '槽2', east: 3, north: 0, kind: 'sheet' },
    { id: 'S3', label: '槽3', east: 6, north: 0, kind: 'candidate' },
    { id: 'Q1', label: '周转空槽', east: 0, north: 5, kind: 'turnover' },
  ],
  current: { A: 'S2', B: 'S1', C: 'S3' },
  oldMoves: [
    { id: 'CA', stallId: 'A', fromSlotId: 'S2', toSlotId: 'S1', done: false },
    { id: 'CB', stallId: 'B', fromSlotId: 'S1', toSlotId: 'S2', done: false },
  ],
}
const cyclePlan = planReplan(cycleItems, cyclePreset, defaultSession(cyclePreset))
printSheet(cyclePreset, cyclePlan)
verifyLegality(cyclePreset, cyclePlan, cycleItems)
const bufferStep = cyclePlan.steps.find(step => step.turnover && step.toSlotId === 'Q1')
assert(Boolean(bufferStep), '依赖环通过借用周转空位 Q1 破环（存在周转借用步骤）')
assert(cyclePlan.status === 'feasible', '合成环在周转空位支持下走通')

console.log('\n' + (failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`))
process.exit(failures === 0 ? 0 : 1)
