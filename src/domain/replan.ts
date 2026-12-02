import { solarVector, footprint, intersection, unionArea, type Rect } from './geometry'
import type { Item, Parameters } from '../core/types'

/** 布置单位置台账中的一个登记槽位（坐标为摊台左下角锚点，X 向东、Y 向北，单位米）。 */
export type SlotKind = 'origin' | 'sheet' | 'turnover' | 'candidate'
export interface LayoutSlot {
  id: string
  label: string
  east: number
  north: number
  kind: SlotKind
  note?: string
}
export interface ForbiddenZone {
  west: number
  east: number
  south: number
  north: number
  label: string
}
/** 原布置单上的一条换位条目；done 表示搭建队已完成，现场以实到槽位为准。 */
export interface OldMove {
  id: string
  stallId: string
  fromSlotId: string
  toSlotId: string
  done: boolean
  note?: string
}
export interface IncidentPreset {
  id: string
  name: string
  story: string
  outageAt: string
  stallIds: string[]
  disabledShelterIds: string[]
  target: Parameters
  slots: LayoutSlot[]
  zones: ForbiddenZone[]
  /** 停用时刻的最新现场：每个摊位实际所在槽位（已完成换位按实到位置入账）。 */
  current: Record<string, string>
  oldMoves: OldMove[]
}

export type VerdictStatus = 'done' | 'confirmed' | 'void'
export interface MoveVerdict {
  moveId: string
  stallId: string
  stallName: string
  status: VerdictStatus
  fromSlotId: string
  toSlotId: string
  destinationLabel: string
  minutes: number
  targetMinutes: number
  pass: boolean
  reason: string
}

export type StepPhase = 'confirm' | 'replan' | 'buffer' | 'buffer-other'
export interface PlanStep {
  seq: number
  stallId: string
  stallName: string
  fromSlotId: string
  toSlotId: string
  fromLabel: string
  toLabel: string
  fromCoords: string
  toCoords: string
  phase: StepPhase
  turnover: boolean
}

export type StallOutcome = 'moved' | 'stay-ok' | 'hold'
export interface StallPlanRow {
  stallId: string
  stallName: string
  width: number
  depth: number
  height: number
  currentSlotId: string
  currentLabel: string
  goalSlotId: string
  goalLabel: string
  goalCoords: string
  minutes: number
  targetMinutes: number
  pass: boolean
  outcome: StallOutcome
  reason?: string
}

export interface HoldStall {
  stallId: string
  stallName: string
  slotId: string
  slotLabel: string
  reason: string
}

export interface TurnoverSlotInfo {
  slot: LayoutSlot
  used: boolean
  stepSeqs: number[]
}

export type ReplanStatus = 'feasible' | 'partial' | 'infeasible'
export interface ReplanCounts {
  stalls: number
  passing: number
  holds: number
  moves: number
  confirm: number
  void: number
  done: number
  turnoverSlots: number
  turnoverUsed: number
}
export interface ReplanPlan {
  presetId: string
  status: ReplanStatus
  headline: string
  summary: string
  targetMinutes: number
  windowLabel: string
  disabledShelterNames: string[]
  rows: StallPlanRow[]
  verdicts: MoveVerdict[]
  steps: PlanStep[]
  holds: HoldStall[]
  turnover: TurnoverSlotInfo[]
  counts: ReplanCounts
  sequenceOk: boolean
  sequenceNote?: string
}

/** 签发前可反复修改的现场会话；切换事件预设会回到该预设的初始现场。 */
export interface ReplanSession {
  presetId: string
  current: Record<string, string>
  disabledShelterIds: string[]
  target: Parameters
}

export interface ReplanOrder {
  id: string
  at: string
  note: string
  fingerprint: string
  session: ReplanSession
  presetName: string
  plan: ReplanPlan
}

export interface StallGeometry {
  id: string
  name: string
  width: number
  depth: number
  height: number
}
export interface ShelterGeometry {
  id: string
  name: string
  rect: Rect
  height: number
}

const num = (value: string | number | undefined, fallback: number, min: number, max: number) => {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? Math.min(max, Math.max(min, numeric)) : fallback
}
const round1 = (value: number) => Math.round(value * 10) / 10
export const coordsLabel = (slot: LayoutSlot) => `(${round1(slot.east)}, ${round1(slot.north)})`
const timeLabel = (hour: number) => {
  const minute = Math.round(hour * 60)
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
}

export function stallRectAt(stall: StallGeometry, slot: LayoutSlot): Rect {
  return { west: slot.east, east: slot.east + stall.width, south: slot.north, north: slot.north + stall.depth }
}

export interface ShadeResult {
  minutes: number
  adequateAvg: number
  targetMinutes: number
  pass: boolean
  rect: Rect
}

/** 与 src/domain/analysis.ts 同一套太阳投影与矩形交叠算法，按任意槽位锚点核算。 */
export function shadeAt(shelters: ShelterGeometry[], rect: Rect, height: number, parameters: Parameters): ShadeResult {
  const start = num(parameters.start, 10, 5, 20)
  const end = num(parameters.end, 14, 5, 20)
  const hours = Math.max(0, end - start)
  const minimum = num(parameters.minCover, 60, 10, 100) / 100
  const targetMinutes = (num(parameters.required, 60, 5, 100) / 100) * hours * 60
  let minutes = 0
  let adequateSum = 0
  for (let time = start; time < end; time += 0.25) {
    const step = Math.min(0.25, end - time)
    const sun = solarVector(num(parameters.latitude, 30, -65, 65), num(parameters.day, 172, 1, 365), time + step / 2)
    if (sun.up < Math.sin((3 * Math.PI) / 180)) continue
    const cuts: Rect[] = []
    for (const shelter of shelters) {
      const gap = shelter.height - height
      if (gap <= 0) continue
      const cut = intersection(rect, footprint(shelter.rect, gap, sun))
      if (cut) cuts.push(cut)
    }
    const totalArea = (rect.east - rect.west) * (rect.north - rect.south)
    const ratio = Math.min(1, unionArea(cuts) / totalArea)
    adequateSum += ratio * step * 60
    if (ratio + 0.000001 < minimum) continue
    minutes += step * 60
  }
  return {
    minutes: round1(minutes),
    adequateAvg: hours > 0 ? round1((adequateSum / (hours * 60)) * 100) : 0,
    targetMinutes: Math.round(targetMinutes),
    pass: minutes >= targetMinutes - 1e-9,
    rect,
  }
}

const overlaps = (a: Rect, b: Rect) => a.west < b.east && a.east > b.west && a.south < b.north && a.north > b.south

interface SequenceMove {
  stallId: string
  fromSlotId: string
  toSlotId: string
  phase: StepPhase
}

function tagPhase(stallId: string, toSlotId: string, goal: Record<string, string>, confirmed: Set<string>, slot: LayoutSlot): StepPhase {
  if (confirmed.has(stallId) && goal[stallId] === toSlotId) return 'confirm'
  if (slot.kind === 'turnover') return 'buffer'
  if (goal[stallId] !== toSlotId) return 'buffer-other'
  return 'replan'
}

/**
 * 合法挪位顺序：每一步的目标槽必须当前无人占用，且摊台矩形不压禁占区、不与其他摊位实到位置交叠。
 * 优先把已就绪的目标移动直接落位；遇到依赖环时，把环上摊位先移入登记的借用周转空位破环，
 * 形成“先腾空、再搬入”的可执行链条。
 */
function chainSequence(args: {
  stalls: StallGeometry[]
  slots: LayoutSlot[]
  zones: ForbiddenZone[]
  current: Record<string, string>
  goal: Record<string, string>
  holdIds: Set<string>
  confirmedIds: Set<string>
}): { moves: SequenceMove[]; usedTurnover: string[]; ok: boolean; reason?: string } {
  const { stalls, slots, zones, current, goal, holdIds, confirmedIds } = args
  const slotById = new Map(slots.map(slot => [slot.id, slot]))
  const stallById = new Map(stalls.map(stall => [stall.id, stall]))
  const allIds = stalls.map(stall => stall.id)
  const movableIds = allIds.filter(id => !holdIds.has(id))
  const turnoverIds = slots.filter(slot => slot.kind === 'turnover').map(slot => slot.id)
  const state: Record<string, string> = { ...current }
  const moves: SequenceMove[] = []
  const usedTurnover = new Set<string>()

  const legal = (stallId: string, toSlotId: string): boolean => {
    const stall = stallById.get(stallId)
    const slot = slotById.get(toSlotId)
    if (!stall || !slot) return false
    const rect = stallRectAt(stall, slot)
    if (zones.some(zone => overlaps(rect, zone))) return false
    for (const otherId of allIds) {
      if (otherId === stallId) continue
      const otherSlotId = state[otherId]
      const otherStall = stallById.get(otherId)
      const otherSlot = otherSlotId ? slotById.get(otherSlotId) : undefined
      if (otherStall && otherSlot && overlaps(rect, stallRectAt(otherStall, otherSlot))) return false
    }
    return true
  }
  const occupancy = () => {
    const map = new Map<string, string>()
    for (const id of allIds) if (state[id]) map.set(state[id], id)
    return map
  }
  const atGoal = () => movableIds.every(id => state[id] === goal[id])
  const emit = (stallId: string, toSlotId: string, phase: StepPhase) => {
    const fromSlotId = state[stallId]
    moves.push({ stallId, fromSlotId, toSlotId, phase })
    state[stallId] = toSlotId
    if (slotById.get(toSlotId)?.kind === 'turnover') usedTurnover.add(toSlotId)
  }

  for (let guard = 0; guard < 80; guard += 1) {
    if (atGoal()) return { moves, usedTurnover: [...usedTurnover], ok: true }
    const occupied = occupancy()
    const ready = movableIds.filter(id => state[id] !== goal[id]
      && !occupied.has(goal[id]) && legal(id, goal[id]))
    if (ready.length) {
      ready.sort((a, b) => Number(confirmedIds.has(b)) - Number(confirmedIds.has(a)) || a.localeCompare(b))
      const id = ready[0]
      emit(id, goal[id], tagPhase(id, goal[id], goal, confirmedIds, slotById.get(goal[id])!))
      continue
    }
    // 无直接落位：沿“目标槽被谁占着”的依赖图找环，用周转空位破环。
    const unmoved = movableIds.filter(id => state[id] !== goal[id])
    const dependency = new Map<string, string | null>()
    for (const id of unmoved) {
      const occupant = occupied.get(goal[id])
      dependency.set(id, occupant && unmoved.includes(occupant) ? occupant : null)
    }
    const cycleMembers = new Set<string>()
    for (const start of unmoved) {
      const trail: string[] = []
      const local = new Set<string>()
      let cursor: string | null = start
      while (cursor && dependency.has(cursor) && dependency.get(cursor)) {
        if (local.has(cursor)) {
          trail.slice(trail.indexOf(cursor)).forEach(id => cycleMembers.add(id))
          break
        }
        local.add(cursor)
        trail.push(cursor)
        cursor = dependency.get(cursor) ?? null
      }
    }
    const movers = [...unmoved].sort((a, b) => Number(cycleMembers.has(b)) - Number(cycleMembers.has(a)) || a.localeCompare(b))
    const bufferOrder = [...turnoverIds, ...slots.map(slot => slot.id).filter(id => !turnoverIds.includes(id))]
    let moved = false
    for (const id of movers) {
      for (const toSlotId of bufferOrder) {
        if (toSlotId === state[id] || occupied.has(toSlotId) || !legal(id, toSlotId)) continue
        const slot = slotById.get(toSlotId)!
        emit(id, toSlotId, slot.kind === 'turnover' ? 'buffer' : 'buffer-other')
        moved = true
        break
      }
      if (moved) break
    }
    if (!moved) return { moves, usedTurnover: [...usedTurnover], ok: false, reason: '没有同时满足腾空与几何安全的下一步。' }
  }
  return { moves, usedTurnover: [...usedTurnover], ok: false, reason: '挪位链条超过安全步数上限。' }
}

/** 链式排序失败时的 BFS 兜底：在“目标槽必须为空且几何安全”的状态图上找最短合法序列。 */
function bfsSequence(args: {
  stalls: StallGeometry[]
  slots: LayoutSlot[]
  zones: ForbiddenZone[]
  current: Record<string, string>
  goal: Record<string, string>
  holdIds: Set<string>
  confirmedIds: Set<string>
}): SequenceMove[] | null {
  const { stalls, slots, zones, current, goal, holdIds, confirmedIds } = args
  const slotById = new Map(slots.map(slot => [slot.id, slot]))
  const stallById = new Map(stalls.map(stall => [stall.id, stall]))
  const allIds = stalls.map(stall => stall.id)
  const movableIds = allIds.filter(id => !holdIds.has(id))
  const keyOf = (state: Record<string, string>) => movableIds.map(id => `${id}:${state[id]}`).sort().join('|')
  const startKey = keyOf(current)
  const goalKey = keyOf(goal)
  if (startKey === goalKey) return []
  const legal = (state: Record<string, string>, stallId: string, toSlotId: string) => {
    const stall = stallById.get(stallId)
    const slot = slotById.get(toSlotId)
    if (!stall || !slot) return false
    const rect = stallRectAt(stall, slot)
    if (zones.some(zone => overlaps(rect, zone))) return false
    for (const otherId of allIds) {
      if (otherId === stallId) continue
      const otherStall = stallById.get(otherId)
      const otherSlot = state[otherId] ? slotById.get(state[otherId]) : undefined
      if (otherStall && otherSlot && overlaps(rect, stallRectAt(otherStall, otherSlot))) return false
    }
    return true
  }
  interface Prev { key: string; move: SequenceMove }
  const previous = new Map<string, Prev>()
  const seen = new Set<string>([startKey])
  const queue: Record<string, string>[] = [{ ...current }]
  while (queue.length) {
    const state = queue.shift()!
    const key = keyOf(state)
    if (key === goalKey) {
      const reversed: SequenceMove[] = []
      let cursorKey = key
      while (previous.has(cursorKey)) {
        const prev = previous.get(cursorKey)!
        reversed.push(prev.move)
        cursorKey = prev.key
      }
      return reversed.reverse().map(move => ({ ...move, phase: tagPhase(move.stallId, move.toSlotId, goal, confirmedIds, slotById.get(move.toSlotId)!) }))
    }
    const occupied = new Map<string, string>()
    for (const id of allIds) if (state[id]) occupied.set(state[id], id)
    for (const stallId of movableIds) {
      const fromSlotId = state[stallId]
      for (const slot of slots) {
        const toSlotId = slot.id
        if (toSlotId === fromSlotId || occupied.has(toSlotId) || !legal(state, stallId, toSlotId)) continue
        const next = { ...state, [stallId]: toSlotId }
        const nextKey = keyOf(next)
        if (seen.has(nextKey)) continue
        seen.add(nextKey)
        previous.set(nextKey, { key, move: { stallId, fromSlotId, toSlotId, phase: 'replan' } })
        queue.push(next)
      }
    }
  }
  return null
}

export function defaultSession(preset: IncidentPreset): ReplanSession {
  return {
    presetId: preset.id,
    current: { ...preset.current },
    disabledShelterIds: [...preset.disabledShelterIds],
    target: { ...preset.target },
  }
}

export function planReplan(items: Item[], preset: IncidentPreset, session: ReplanSession): ReplanPlan {
  const slotById = new Map(preset.slots.map(slot => [slot.id, slot]))
  const itemById = new Map(items.map(item => [item.id, item]))
  const stalls: StallGeometry[] = preset.stallIds.map(id => {
    const item = itemById.get(id)
    return {
      id,
      name: item?.name ?? id,
      width: num(item?.values.width, 1.5, 0.5, 30),
      depth: num(item?.values.depth, 1.2, 0.5, 30),
      height: num(item?.values.height, 0.8, 0, 10),
    }
  })
  const shelters: ShelterGeometry[] = items
    .filter(item => item.values.kind === '棚面')
    .map(item => ({
      id: item.id,
      name: item.name,
      rect: {
        west: num(item.values.east, 0, -100, 100),
        east: num(item.values.east, 0, -100, 100) + num(item.values.width, 3, 0.5, 30),
        south: num(item.values.north, 0, -100, 100),
        north: num(item.values.north, 0, -100, 100) + num(item.values.depth, 3, 0.5, 30),
      },
      height: num(item.values.height, 3, 0, 10),
    }))
  const activeShelters = shelters.filter(shelter => !session.disabledShelterIds.includes(shelter.id))
  const disabledShelterNames = session.disabledShelterIds.map(id => shelters.find(shelter => shelter.id === id)?.name ?? id)
  const stallById = new Map(stalls.map(stall => [stall.id, stall]))
  const current = { ...preset.current, ...session.current }
  const target = session.target

  const evalCache = new Map<string, ShadeResult>()
  const evalAt = (stallId: string, slotId: string): ShadeResult => {
    const cacheKey = `${stallId}@${slotId}`
    const cached = evalCache.get(cacheKey)
    if (cached) return cached
    const stall = stallById.get(stallId)!
    const slot = slotById.get(slotId)!
    const result = shadeAt(activeShelters, stallRectAt(stall, slot), stall.height, target)
    evalCache.set(cacheKey, result)
    return result
  }
  const zoneBlockedAt = (stallId: string, slotId: string) => {
    const stall = stallById.get(stallId)!
    const slot = slotById.get(slotId)!
    const rect = stallRectAt(stall, slot)
    return preset.zones.some(zone => overlaps(rect, zone))
  }

  // 1) 原布置单条目核对：已完成按实到位置；待执行条目区分“仍可确认”与“立即失效”。
  const verdicts: MoveVerdict[] = []
  const confirmedIds = new Set<string>()
  const forcedGoal = new Map<string, string>()
  for (const move of preset.oldMoves) {
    const stall = stallById.get(move.stallId)
    const destination = slotById.get(move.toSlotId)
    if (!stall || !destination) continue
    if (move.done) {
      const actualSlotId = current[move.stallId] ?? move.toSlotId
      const actualSlot = slotById.get(actualSlotId) ?? destination
      const result = evalAt(move.stallId, actualSlot.id)
      verdicts.push({
        moveId: move.id, stallId: move.stallId, stallName: stall.name, status: 'done',
        fromSlotId: move.fromSlotId, toSlotId: move.toSlotId, destinationLabel: actualSlot.label,
        minutes: result.minutes, targetMinutes: result.targetMinutes, pass: result.pass,
        reason: `换位已完成，按现场实到位置「${actualSlot.label} ${coordsLabel(actualSlot)}」起算；该位置当前达标 ${result.pass ? '是' : '否'}（${result.minutes}/${result.targetMinutes} 分钟）。`,
      })
      continue
    }
    const result = evalAt(move.stallId, move.toSlotId)
    const zoneBlocked = zoneBlockedAt(move.stallId, move.toSlotId)
    if (result.pass && !zoneBlocked) {
      verdicts.push({
        moveId: move.id, stallId: move.stallId, stallName: stall.name, status: 'confirmed',
        fromSlotId: move.fromSlotId, toSlotId: move.toSlotId, destinationLabel: destination.label,
        minutes: result.minutes, targetMinutes: result.targetMinutes, pass: true,
        reason: `停用后该目标槽在剩余棚面下仍达到原遮阴目标（${result.minutes}/${result.targetMinutes} 分钟），重算期间可照常照做，写入新单首批步骤。`,
      })
      confirmedIds.add(move.stallId)
      forcedGoal.set(move.stallId, move.toSlotId)
    } else {
      const why = zoneBlocked
        ? '目标槽压占禁占区域'
        : `剩余棚面下仅 ${result.minutes} 分钟，低于原目标 ${result.targetMinutes} 分钟`
      verdicts.push({
        moveId: move.id, stallId: move.stallId, stallName: stall.name, status: 'void',
        fromSlotId: move.fromSlotId, toSlotId: move.toSlotId, destinationLabel: destination.label,
        minutes: result.minutes, targetMinutes: result.targetMinutes, pass: false,
        reason: `受棚面停用影响立即失效：${why}；原条目不再执行，纳入本次重排。`,
      })
    }
  }

  // 2) 位置分配 CSP：每个摊位在“达标登记槽”与“留在当前槽”之间决策，
  //    满足槽位唯一与终态矩形不重叠；已确认条目强制落向原目标槽。
  const ids = stalls.map(stall => stall.id)
  const domains = new Map<string, Array<{ slotId: string; minutes: number }>>()
  for (const id of ids) {
    let options = preset.slots
      .map(slot => ({ slotId: slot.id, result: evalAt(id, slot.id) }))
      .filter(entry => entry.result.pass && !zoneBlockedAt(id, entry.slotId))
      .map(entry => ({ slotId: entry.slotId, minutes: entry.result.minutes }))
    const forced = forcedGoal.get(id)
    if (forced) options = options.filter(option => option.slotId === forced)
    domains.set(id, options)
  }
  const order = [...stalls].sort((a, b) => {
    const fa = forcedGoal.has(a.id) ? 0 : 1
    const fb = forcedGoal.has(b.id) ? 0 : 1
    return fa - fb || domains.get(a.id)!.length - domains.get(b.id)!.length || a.id.localeCompare(b.id)
  })

  interface Best { goal: Record<string, string>; passCount: number; moveCount: number; key: string }
  let best: Best | null = null
  const assignment: Record<string, string> = {}
  const usedSlots = new Set<string>()
  const placedRects: Array<{ stallId: string; rect: Rect }> = []
  const canPlace = (stallId: string, slotId: string) => {
    const rect = stallRectAt(stallById.get(stallId)!, slotById.get(slotId)!)
    return !placedRects.some(entry => overlaps(rect, entry.rect))
  }
  const consider = () => {
    let passCount = 0
    let moveCount = 0
    for (const id of ids) {
      const goalSlot = assignment[id]
      if (domains.get(id)!.some(option => option.slotId === goalSlot)) passCount += 1
      if (goalSlot !== current[id]) moveCount += 1
    }
    const key = ids.map(id => assignment[id]).join('|')
    const candidate: Best = { goal: { ...assignment }, passCount, moveCount, key }
    if (!best || passCount > best.passCount
      || (passCount === best.passCount && moveCount < best.moveCount)
      || (passCount === best.passCount && moveCount === best.moveCount && key < best.key)) {
      best = candidate
    }
  }
  const dfs = (index: number, passCountSoFar: number) => {
    if (best && passCountSoFar + (order.length - index) < best.passCount) return
    if (index === order.length) {
      consider()
      return
    }
    const id = order[index].id
    const branches: string[] = []
    const forced = forcedGoal.get(id)
    if (forced) {
      branches.push(forced)
    } else {
      const holdSlot = current[id]
      if (slotById.has(holdSlot)) branches.push(holdSlot)
      for (const option of domains.get(id)!) if (!branches.includes(option.slotId)) branches.push(option.slotId)
    }
    for (const slotId of branches) {
      if (usedSlots.has(slotId) || !canPlace(id, slotId)) continue
      const isPassBranch = domains.get(id)!.some(option => option.slotId === slotId)
      assignment[id] = slotId
      usedSlots.add(slotId)
      placedRects.push({ stallId: id, rect: stallRectAt(stallById.get(id)!, slotById.get(slotId)!) })
      dfs(index + 1, passCountSoFar + (isPassBranch ? 1 : 0))
      delete assignment[id]
      usedSlots.delete(slotId)
      placedRects.splice(placedRects.findIndex(entry => entry.stallId === id), 1)
    }
  }
  dfs(0, 0)
  const goal = best!.goal
  const holdIds = new Set<string>()
  const rows: StallPlanRow[] = []
  for (const stall of stalls) {
    const id = stall.id
    const goalSlotId = goal[id]
    const goalSlot = slotById.get(goalSlotId)!
    const currentSlotId = current[id]
    const currentSlot = slotById.get(currentSlotId) ?? goalSlot
    const result = evalAt(id, goalSlotId)
    const isPassGoal = domains.get(id)!.some(option => option.slotId === goalSlotId)
    let outcome: StallPlanRow['outcome']
    let reason: string | undefined
    if (!isPassGoal) {
      outcome = 'hold'
      holdIds.add(id)
      const domainCount = domains.get(id)!.length
      const currentResult = evalAt(id, currentSlot.id)
      reason = domainCount === 0
        ? `剩余棚面（${disabledShelterNames.length ? activeShelters.map(s => s.name).join('、') || '无登记棚面' : '无'}）在 ${timeLabel(num(target.start, 14, 5, 20))}–${timeLabel(num(target.end, 18, 5, 20))} 时段内，没有任何登记槽位能达到 ${result.targetMinutes} 分钟达标覆盖（当前实到位置仅 ${currentResult.minutes} 分钟）；先停在原地「${currentSlot.label}」。`
        : `存在 ${domainCount} 个达标槽位，但与其他摊位终态占位或禁占区冲突，无法在“先腾空再搬入”下同时走通；该摊先停在原地「${currentSlot.label}」。`
    } else if (goalSlotId === currentSlotId) {
      outcome = 'stay-ok'
    } else {
      outcome = 'moved'
    }
    rows.push({
      stallId: id, stallName: stall.name, width: stall.width, depth: stall.depth, height: stall.height,
      currentSlotId: currentSlot.id, currentLabel: currentSlot.label,
      goalSlotId: goalSlot.id, goalLabel: goalSlot.label, goalCoords: coordsLabel(goalSlot),
      minutes: result.minutes, targetMinutes: result.targetMinutes, pass: result.pass, outcome, reason,
    })
  }

  // 3) 合法挪位顺序（链式 + BFS 兜底）。
  let sequence = chainSequence({ stalls, slots: preset.slots, zones: preset.zones, current, goal, holdIds, confirmedIds })
  let sequenceNote: string | undefined
  if (!sequence.ok) {
    const fallback = bfsSequence({ stalls, slots: preset.slots, zones: preset.zones, current, goal, holdIds, confirmedIds })
    if (fallback) sequence = { moves: fallback, usedTurnover: preset.slots.filter(s => s.kind === 'turnover' && fallback.some(m => m.toSlotId === s.id)).map(s => s.id), ok: true }
    else sequenceNote = sequence.reason
  }
  const steps: PlanStep[] = sequence.moves.map((move, index) => {
    const fromSlot = slotById.get(move.fromSlotId)!
    const toSlot = slotById.get(move.toSlotId)!
    const stall = stallById.get(move.stallId)!
    return {
      seq: index + 1, stallId: move.stallId, stallName: stall.name,
      fromSlotId: move.fromSlotId, toSlotId: move.toSlotId,
      fromLabel: fromSlot.label, toLabel: toSlot.label,
      fromCoords: coordsLabel(fromSlot), toCoords: coordsLabel(toSlot),
      phase: move.phase, turnover: toSlot.kind === 'turnover',
    }
  })
  const turnover: TurnoverSlotInfo[] = preset.slots
    .filter(slot => slot.kind === 'turnover')
    .map(slot => ({
      slot,
      used: steps.some(step => step.toSlotId === slot.id),
      stepSeqs: steps.filter(step => step.toSlotId === slot.id).map(step => step.seq),
    }))
  const holds: HoldStall[] = rows.filter(row => row.outcome === 'hold').map(row => ({
    stallId: row.stallId, stallName: row.stallName, slotId: row.currentSlotId, slotLabel: row.currentLabel, reason: row.reason!,
  }))
  const counts: ReplanCounts = {
    stalls: ids.length,
    passing: rows.filter(row => row.pass).length,
    holds: holds.length,
    moves: steps.length,
    confirm: verdicts.filter(v => v.status === 'confirmed').length,
    void: verdicts.filter(v => v.status === 'void').length,
    done: verdicts.filter(v => v.status === 'done').length,
    turnoverSlots: turnover.length,
    turnoverUsed: turnover.filter(info => info.used).length,
  }
  const status: ReplanStatus = !sequence.ok || sequenceNote
    ? 'infeasible'
    : holds.length > 0
      ? (counts.passing > 0 ? 'partial' : 'infeasible')
      : 'feasible'
  const windowLabel = `${timeLabel(num(target.start, 10, 5, 20))}–${timeLabel(num(target.end, 14, 5, 20))} 真太阳时`
  const headline = status === 'feasible'
    ? `新单可走通：${counts.passing}/${counts.stalls} 摊达到原遮阴目标，${steps.length} 步挪位全部满足先腾空再搬入`
    : status === 'partial'
      ? `部分通行：${counts.passing}/${counts.stalls} 摊可重排达标，${holds.length} 摊先停在原地`
      : `找不到走得通的挪位顺序：${holds.length}/${counts.stalls} 摊先停在原地`
  const summary = `停用时刻 ${preset.outageAt}，停用棚面：${disabledShelterNames.join('、') || '未登记'}；按原目标（${windowLabel}，覆盖率门槛 ${num(target.minCover, 60, 10, 100)}%、达标时长占比 ${num(target.required, 60, 5, 100)}%，每摊需 ${rows[0]?.targetMinutes ?? 0} 分钟）重算。原单 ${counts.done} 条已完成换位按实到位置入账，${counts.confirm} 条仍可安全照做并确认，${counts.void} 条受停用影响立即失效；登记借用周转空位 ${counts.turnoverSlots} 处${counts.turnoverUsed ? `，本单实际借用 ${counts.turnoverUsed} 处` : '，本单暂未占用、随单登记备用'}。`
  return {
    presetId: preset.id, status, headline, summary,
    targetMinutes: rows[0]?.targetMinutes ?? 0, windowLabel, disabledShelterNames,
    rows, verdicts, steps, holds, turnover, counts,
    sequenceOk: sequence.ok, sequenceNote,
  }
}

export function fingerprintPlan(session: ReplanSession, plan: ReplanPlan): string {
  return JSON.stringify({
    presetId: session.presetId,
    current: session.current,
    disabled: session.disabledShelterIds,
    target: session.target,
    goal: plan.rows.map(row => [row.stallId, row.goalSlotId]),
    steps: plan.steps.map(step => [step.stallId, step.fromSlotId, step.toSlotId]),
  })
}
