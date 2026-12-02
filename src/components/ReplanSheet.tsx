import { useMemo, useState } from 'react'
import { exportReplanOrder } from '../core/exports'
import { rowTime } from '../core/workspace'
import { scenarios } from '../domain/controls'
import { incidentPresets, getIncidentPreset } from '../domain/incidents'
import { coordsLabel, defaultSession, fingerprintPlan, planReplan, type ReplanOrder } from '../domain/replan'
import { useWorkspace, workspace } from '../store'
import { Button, StatusPill } from '../library'

const phaseLabel: Record<string, string> = {
  confirm: '原单确认',
  replan: '新单挪位',
  buffer: '周转借用',
  'buffer-other': '临时腾挪',
}
const statusLabel: Record<string, string> = {
  feasible: '新单可签发',
  partial: '部分通行·含原地待停',
  infeasible: '无可行顺序',
}

export default function ReplanSheet() {
  const { items, role, replan } = useWorkspace()
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const session = replan?.session ?? defaultSession(incidentPresets[0])
  const preset = getIncidentPreset(session.presetId)
  const plan = useMemo(() => planReplan(items, preset, session), [items, preset, session])
  const orders: ReplanOrder[] = replan?.orders ?? []
  const latest = orders[0]
  const stale = latest ? latest.fingerprint !== fingerprintPlan(session, plan) : false
  const shelterItems = items.filter(item => item.values.kind === '棚面')
  const targetChoice = scenarios.find(scenario => Object.entries(scenario.values).every(([key, value]) => session.target[key] === value))?.name ?? 'custom'
  const readonly = role === 'reader'

  function patchCurrent(stallId: string, slotId: string) {
    setError(workspace.replanPatch({ current: { ...session.current, [stallId]: slotId } }))
  }
  function toggleShelter(shelterId: string) {
    const next = session.disabledShelterIds.includes(shelterId)
      ? session.disabledShelterIds.filter(id => id !== shelterId)
      : [...session.disabledShelterIds, shelterId]
    setError(workspace.replanPatch({ disabledShelterIds: next }))
  }
  function chooseTarget(name: string) {
    const scenario = scenarios.find(item => item.name === name)
    if (scenario) setError(workspace.replanPatch({ target: { ...scenario.values } }))
  }
  function submitSign() {
    const result = workspace.signReplan(note, plan, session)
    setError(result)
    if (!result) setNote('')
  }

  return <section className="panel replan-sheet" data-testid="replan-sheet" aria-label="棚面停用重排布置单">
    <header className="replan-head">
      <div>
        <h2>棚面停用 · 遮阴重排布置单</h2>
        <p>{preset.story}</p>
      </div>
      <StatusPill tone={plan.status === 'feasible' ? 'good' : 'warn'} data-testid="replan-status">{statusLabel[plan.status]}</StatusPill>
    </header>

    <div className="scenarios replan-presets" aria-label="停用事件预设">
      {incidentPresets.map((event, index) => <button key={event.id} type="button"
        data-testid={`replan-preset-${index}`} className="scenario" aria-pressed={session.presetId === event.id}
        onClick={() => { setError(workspace.replanSelect(event.id)); setNote('') }}>
        <strong>{event.name}</strong>
        <small>停用时刻 {event.outageAt} · 停用 {event.disabledShelterIds.join('、')} · {event.id}</small>
      </button>)}
    </div>

    <div className="replan-grid">
      <div className="replan-controls">
        <fieldset className="replan-block">
          <legend>停用棚面（重算时剔除其投影）</legend>
          <div className="replan-checks">
            {shelterItems.map(item => <label key={item.id}>
              <input type="checkbox" data-testid={`disable-${item.id}`} checked={session.disabledShelterIds.includes(item.id)}
                disabled={readonly} onChange={() => toggleShelter(item.id)} />
              {item.name} <code>{item.id}</code>
            </label>)}
          </div>
          <p className="replan-hint">取消勾选表示棚面恢复；签发前现场变化都按最新勾选与位置重算。</p>
        </fieldset>

        <label className="field replan-block">
          <span>原遮阴目标参数</span>
          <select data-testid="replan-target" value={targetChoice} disabled={readonly} onChange={event => chooseTarget(event.target.value)}>
            {scenarios.map(scenario => <option key={scenario.name} value={scenario.name}>
              {scenario.name}（{scenario.values.start}–{scenario.values.end} 点）
            </option>)}
            {targetChoice === 'custom' && <option value="custom">自定义参数</option>}
          </select>
          <small className="replan-hint">
            纬度 {session.target.latitude}° · 年内日序 {session.target.day} · 真太阳时 {session.target.start}–{session.target.end} ·
            覆盖率门槛 {session.target.minCover}% · 达标时长占比 {session.target.required}% · 每摊需 {plan.targetMinutes} 分钟
          </small>
        </label>

        <fieldset className="replan-block">
          <legend>最新现场位置（已完成换位按实到槽位）</legend>
          <div className="replan-pos-list">
            {plan.rows.map(row => <label key={row.stallId} className="replan-pos-row">
              <span className="replan-pos-name">{row.stallName}<small>{row.stallId}</small></span>
              <select data-testid={`pos-${row.stallId}`} disabled={readonly}
                value={session.current[row.stallId] ?? row.currentSlotId}
                onChange={event => patchCurrent(row.stallId, event.target.value)}>
                {preset.slots.map(slot => <option key={slot.id} value={slot.id}>
                  {slot.id} · {slot.label} {coordsLabel(slot)}
                </option>)}
              </select>
            </label>)}
          </div>
          <div className="actions action-row">
            <Button className="small-button" data-testid="replan-reset" disabled={readonly}
              onClick={() => setError(workspace.replanReset())}>恢复事件初始现场</Button>
          </div>
        </fieldset>
      </div>

      <div className="replan-output">
        <section className="replan-subpanel">
          <h3 data-testid="replan-headline">{plan.headline}</h3>
          <p>{plan.summary}</p>
          <dl className="metrics">
            <div className="metric"><dt>达标摊位</dt><dd><strong>{plan.counts.passing}/{plan.counts.stalls}</strong><small>按原目标时长</small></dd></div>
            <div className="metric"><dt>挪位步骤</dt><dd><strong>{plan.counts.moves}</strong><small>含周转借用 {plan.counts.turnoverUsed} 处</small></dd></div>
            <div className="metric"><dt>先停原地</dt><dd><strong>{plan.counts.holds}</strong><small>页面逐项标明</small></dd></div>
            <div className="metric"><dt>确认 / 失效</dt><dd><strong>{plan.counts.confirm}/{plan.counts.void}</strong><small>原单条目核对</small></dd></div>
            <div className="metric"><dt>借用周转位</dt><dd><strong>{plan.counts.turnoverSlots}</strong><small>随单登记 {plan.counts.turnoverUsed} 处已用</small></dd></div>
          </dl>
        </section>

        <section className="replan-subpanel replan-hold" data-testid="hold-stalls">
          <h3>哪些摊位先停在原地</h3>
          {plan.holds.length === 0
            ? <p className="replan-ok-note" data-testid="hold-empty">本次重排为每个摊位都找到了满足遮阴目标且互不冲突的位置，没有需要先停在原地的摊位。</p>
            : <ul className="hold-list">
              {plan.holds.map(hold => <li key={hold.stallId} data-testid={`hold-${hold.stallId}`}>
                <StatusPill tone="warn">先停原地</StatusPill>
                <div><h4>{hold.stallName} <small>{hold.stallId} · 现位 {hold.slotLabel}</small></h4><p>{hold.reason}</p></div>
              </li>)}
            </ul>}
        </section>

        <section className="replan-subpanel">
          <h3>受停用影响的原安排核对</h3>
          <ul className="verdict-list" data-testid="old-verdicts">
            {plan.verdicts.map(verdict => <li key={verdict.moveId} className={`verdict verdict-${verdict.status}`} data-testid={`verdict-${verdict.moveId}`}>
              <StatusPill tone={verdict.status === 'confirmed' ? 'good' : verdict.status === 'void' ? 'warn' : 'neutral'}>
                {verdict.status === 'done' ? '已完成·按实到' : verdict.status === 'confirmed' ? '照常确认' : '立即失效'}
              </StatusPill>
              <div>
                <h4>{verdict.stallName} <small>{verdict.moveId} · {verdict.fromSlotId} → {verdict.toSlotId}（{verdict.destinationLabel}）</small></h4>
                <p>{verdict.reason}</p>
              </div>
            </li>)}
          </ul>
        </section>

        <section className="replan-subpanel">
          <h3>新单挪位顺序</h3>
          <p className="replan-hint">每一步都先确认目标槽已腾空、摊台矩形不压禁占区且不与其他在摊摊位交叠；周转空位破环步骤单独标注。</p>
          {plan.steps.length === 0
            ? <p className="empty">最新现场与目标排布一致，无需挪位。</p>
            : <ol className="move-sequence" data-testid="move-sequence">
              {plan.steps.map(step => <li key={step.seq} className={`move-step phase-${step.phase}`} data-testid={`step-${step.seq}`}>
                <span className="step-no" aria-hidden="true">{step.seq}</span>
                <div className="step-body">
                  <div className="step-title">
                    <strong>{step.stallName}</strong><span className="step-id">{step.stallId}</span>
                    <StatusPill tone={step.phase === 'confirm' ? 'good' : step.turnover ? 'warn' : 'neutral'}>{phaseLabel[step.phase] ?? step.phase}</StatusPill>
                  </div>
                  <div className="step-route">
                    <span className="route-slot from"><span className="route-label">腾出/离开</span>{step.fromLabel} <code>{step.fromCoords}</code></span>
                    <span className="route-arrow" aria-hidden="true">→</span>
                    <span className="route-slot to"><span className="route-label">搬入</span>{step.toLabel} <code>{step.toCoords}</code></span>
                  </div>
                </div>
              </li>)}
            </ol>}
          {!plan.sequenceOk && <p className="feedback" role="alert">{plan.sequenceNote ?? '未找到合法挪位顺序。'}</p>}
        </section>

        <section className="replan-subpanel" data-testid="turnover-slots">
          <h3>借用周转空位（写进布置单）</h3>
          <div className="turnover-grid">
            {plan.turnover.map(info => <div key={info.slot.id} className={`turnover-card${info.used ? ' used' : ''}`} data-testid={`turnover-${info.slot.id}`}>
              <div className="turnover-head">
                <strong><code>{info.slot.id}</code> · {info.slot.label}</strong>
                <StatusPill tone={info.used ? 'warn' : 'neutral'}>
                  {info.used ? `第 ${info.stepSeqs.join('、')} 步借用` : '已登记·备用'}
                </StatusPill>
              </div>
              <p>坐标 {coordsLabel(info.slot)}（X 向东，Y 向北）{info.slot.note ? `；${info.slot.note}` : ''}</p>
            </div>)}
          </div>
        </section>

        <section className="replan-subpanel">
          <h3>重排后遮阴核算（原目标）</h3>
          <div className="table-scroll">
            <table aria-label="重排后各摊位遮阴时长" data-testid="goal-rows">
              <thead><tr><th>摊位</th><th>当前槽位</th><th>新单槽位</th><th>达标分钟</th><th>结论</th></tr></thead>
              <tbody>
                {plan.rows.map(row => <tr key={row.stallId} data-testid={`goal-row-${row.stallId}`}>
                  <th scope="row">{row.stallName}<small> {row.stallId}</small></th>
                  <td>{row.currentLabel} <code>{row.currentSlotId}</code></td>
                  <td>{row.goalLabel} <code>{row.goalSlotId}</code> <small>{row.goalCoords}</small></td>
                  <td>{row.minutes} / {row.targetMinutes} 分钟</td>
                  <td><StatusPill tone={row.outcome === 'hold' ? 'warn' : row.pass ? 'good' : 'warn'}>
                    {row.outcome === 'hold' ? '先停原地' : row.outcome === 'stay-ok' ? '原位已达标' : '挪入新位达标'}
                  </StatusPill></td>
                </tr>)}
              </tbody>
            </table>
          </div>
        </section>

        <section className="replan-subpanel replan-sign">
          <div className="actions">
            <h3>签发新遮阴布置单</h3>
            {latest && <StatusPill tone={stale ? 'warn' : 'good'}>{stale ? '已签发快照·现场有变更需重签' : '最新快照已签发'}</StatusPill>}
          </div>
          {latest && <div className="signed-note" data-testid="replan-latest">
            <p>{latest.note}</p>
            <small>{rowTime(latest.at)} · {latest.presetName} · 凭证 {latest.id.slice(0, 8)}</small>
            <div className="actions action-row">
              <Button primary data-testid="replan-export" disabled={readonly} onClick={() => exportReplanOrder(latest)}>导出新单凭证 JSON</Button>
            </div>
          </div>}
          <label className="field">
            <span>签发交接说明</span>
            <textarea rows={3} data-testid="replan-note" disabled={role !== 'reviewer'} value={note}
              onChange={event => setNote(event.target.value)}
              placeholder="记录停用棚面、重排结论与先停原地的摊位；复核员签发后可导出 JSON 凭证。" />
          </label>
          <div className="actions action-row">
            <Button primary data-testid="replan-sign" disabled={role !== 'reviewer' || plan.status === 'infeasible'} onClick={submitSign}>签发新布置单</Button>
            {orders.length > 1 && <span className="replan-hint">已有 {orders.length} 份签发快照，下方可导出历史凭证。</span>}
          </div>
          {error && <p className="feedback" role="alert">{error}</p>}
          {role !== 'reviewer' && <p className="replan-hint">当前身份为{role === 'operator' ? '录入员' : '访客'}：可更新现场位置并查看重算，签发请切换到复核员。</p>}
          {plan.status === 'infeasible' && <p className="feedback">当前重算没有走得通的挪位顺序，不能签发；请按上方清单让相关摊位先停在原地，或更新现场位置后重算。</p>}
          {orders.length > 0 && <details className="replan-history">
            <summary>历史签发凭证（{orders.length}）</summary>
            <ul>
              {orders.map(order => <li key={order.id}>
                <span><strong>{order.presetName}</strong> · {rowTime(order.at)} · {order.note}</span>
                <Button className="small-button" disabled={readonly} onClick={() => exportReplanOrder(order)}>导出</Button>
              </li>)}
            </ul>
          </details>}
        </section>
      </div>
    </div>
  </section>
}
