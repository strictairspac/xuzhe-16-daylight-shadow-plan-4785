import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { incidentPresets, getIncidentPreset } from '../domain/incidents'
import { defaultSession, fingerprintPlan, type ReplanPlan, type ReplanSession } from '../domain/replan'
import { readState, writeState } from './storage'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import type { Item, Parameters, Role, State } from './types'

export function createWorkspace() {
  let current: State = readState() ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator' }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
    replanSession(): ReplanSession {
      return current.replan?.session ?? defaultSession(incidentPresets[0])
    },
    replanSelect(presetId: string) {
      if (current.role === 'reader') return '访客仅可查看布置单。'
      const preset = getIncidentPreset(presetId)
      const session = defaultSession(preset)
      return commit({ ...current, replan: { session, orders: current.replan?.orders ?? [] } })
    },
    replanPatch(patch: Partial<ReplanSession>) {
      if (current.role === 'reader') return '访客仅可查看布置单。'
      const session: ReplanSession = { ...(current.replan?.session ?? defaultSession(incidentPresets[0])), ...patch }
      return commit({ ...current, replan: { session, orders: current.replan?.orders ?? [] } })
    },
    replanReset() {
      if (current.role === 'reader') return '访客仅可查看布置单。'
      const session = defaultSession(getIncidentPreset(current.replan?.session.presetId ?? incidentPresets[0].id))
      return commit({ ...current, replan: { session, orders: current.replan?.orders ?? [] } })
    },
    signReplan(note: string, plan: ReplanPlan, session: ReplanSession) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发新布置单。'
      if (!note.trim()) return '请填写新单交接说明。'
      if (plan.status === 'infeasible') return '当前重算没有走得通的挪位顺序，请先按页面标注保留原地摊位或更新现场位置。'
      const order = {
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        note: note.trim(),
        fingerprint: fingerprintPlan(session, plan),
        session: structuredClone(session),
        presetName: getIncidentPreset(session.presetId).name,
        plan,
      }
      const replan = { session: structuredClone(session), orders: [order, ...(current.replan?.orders ?? [])] }
      return commit({ ...current, replan })
    },
  }
}

export const workspace = createWorkspace()
