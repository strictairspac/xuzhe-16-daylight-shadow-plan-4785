import type { IncidentPreset } from './replan'

/**
 * 停用事件演练数据。坐标沿用 src/domain/records.ts 的东车口原点（X 向东、Y 向北，米）。
 * 槽位台账包含：六个原位槽、原布置单目标槽、风车廊影候选槽、以及借用周转空位。
 */
export const incidentPresets: IncidentPreset[] = [
  {
    id: 'RP-LATE-1520',
    name: '晚场·河柳口辅篷停用',
    story: '秋日偏晚开场（真太阳时 14:00–18:00，年内日序 275），15:20 登记 C02 河柳口辅篷临时停用。搭建队仍按原双篷布置单挪摊：T05 的换位已完成并停在原单牌台槽，其余条目待执行。晚场棚影快速东扫，C01 风车廊顶篷在廊东北侧只留一条窄影带，无法同时容纳全部六摊。',
    outageAt: '15:20 真太阳时',
    stallIds: ['T01', 'T02', 'T03', 'T04', 'T05', 'T06'],
    disabledShelterIds: ['C02'],
    target: { latitude: 30, day: 275, start: 14, end: 18, minCover: 60, required: 60 },
    zones: [
      { west: 12, east: 16, south: 3.2, north: 5.6, label: '东车口出口通道（T05 不得压占东向出口线）' },
    ],
    slots: [
      { id: 'O01', label: 'T01 入口导览桌原位', east: 0, north: 2, kind: 'origin' },
      { id: 'O02', label: 'T02 手工织带箱原位', east: 2.4, north: 2, kind: 'origin' },
      { id: 'O03', label: 'T03 干花标本桌原位', east: 4.7, north: 1.2, kind: 'origin' },
      { id: 'O04', label: 'T04 河风故事角原位', east: 8, north: 3, kind: 'origin' },
      { id: 'O05', label: 'T05 公交方向牌台原位', east: 10, north: 4.3, kind: 'origin' },
      { id: 'O06', label: 'T06 旧纸折叠坡台原位', east: 5.8, north: 5.2, kind: 'origin' },
      { id: 'D01', label: '原单·入口侧槽', east: 10, north: 3.5, kind: 'sheet' },
      { id: 'D02', label: '原单·织带侧槽', east: 9.5, north: 3, kind: 'sheet' },
      { id: 'D03', label: '原单·干花侧槽（压出口线）', east: 10.5, north: 3.6, kind: 'sheet' },
      { id: 'D04', label: '原单·故事角槽（压出口线）', east: 10, north: 2.5, kind: 'sheet' },
      { id: 'D05', label: '原单·牌台槽（T05 已实到）', east: 10.2, north: 4, kind: 'sheet' },
      { id: 'D06', label: '原单·廊影折返槽', east: 5.3, north: 3.2, kind: 'sheet' },
      { id: 'L01', label: '风车廊影·西南槽', east: 5.5, north: 1.7, kind: 'candidate' },
      { id: 'L03', label: '风车廊影·东北槽', east: 6.5, north: 4.2, kind: 'candidate' },
      { id: 'L04', label: '风车廊影·西北槽', east: 4.5, north: 4.2, kind: 'candidate' },
      { id: 'L05', label: '风车廊影·中槽', east: 5.9, north: 2.5, kind: 'candidate' },
      { id: 'L06', label: '风车廊影·东槽', east: 6, north: 1.6, kind: 'candidate' },
      { id: 'L07', label: '风车廊影·北槽', east: 5.8, north: 3.5, kind: 'candidate' },
      { id: 'Q01', label: '东车口借用周转空位', east: 13, north: 0.4, kind: 'turnover', note: '向车口管理方借用的临时周转位，挪摊时可先停放一摊。' },
      { id: 'Q02', label: '西车口借用周转空位', east: -3.2, north: 0.6, kind: 'turnover', note: '西侧回车场地边角，登记为备用周转空位。' },
    ],
    current: { T01: 'O01', T02: 'O02', T03: 'O03', T04: 'O04', T05: 'D05', T06: 'O06' },
    oldMoves: [
      { id: 'L-M1', stallId: 'T01', fromSlotId: 'O01', toSlotId: 'D01', done: false },
      { id: 'L-M2', stallId: 'T02', fromSlotId: 'O02', toSlotId: 'D02', done: false },
      { id: 'L-M3', stallId: 'T03', fromSlotId: 'O03', toSlotId: 'D03', done: false },
      { id: 'L-M4', stallId: 'T04', fromSlotId: 'O04', toSlotId: 'D04', done: false },
      { id: 'L-M5', stallId: 'T05', fromSlotId: 'O05', toSlotId: 'D05', done: true },
      { id: 'L-M6', stallId: 'T06', fromSlotId: 'O06', toSlotId: 'D06', done: false },
    ],
  },
  {
    id: 'RP-NOON-1140',
    name: '午间·辅篷停用（完整可通行）',
    story: '夏集午间场（真太阳时 10:00–14:00，年内日序 172），11:40 C02 河柳口辅篷停用。T01、T06 的原单换位已经完成，按实到位置入账；T02、T03 朝风车廊内缘的换位在仅剩 C01 时仍满足原遮阴目标，可照常确认；T04、T05 原东移安排依赖 C02 投影，立即失效，改排到廊北候选槽。',
    outageAt: '11:40 真太阳时',
    stallIds: ['T01', 'T02', 'T03', 'T04', 'T05', 'T06'],
    disabledShelterIds: ['C02'],
    target: { latitude: 30, day: 172, start: 10, end: 14, minCover: 60, required: 60 },
    zones: [
      { west: 12, east: 16, south: 3.2, north: 5.6, label: '东车口出口通道（T05 不得压占东向出口线）' },
    ],
    slots: [
      { id: 'O01', label: 'T01 入口导览桌原位', east: 0, north: 2, kind: 'origin' },
      { id: 'O02', label: 'T02 手工织带箱原位', east: 2.4, north: 2, kind: 'origin' },
      { id: 'O03', label: 'T03 干花标本桌原位', east: 4.7, north: 1.2, kind: 'origin' },
      { id: 'O04', label: 'T04 河风故事角原位', east: 8, north: 3, kind: 'origin' },
      { id: 'O05', label: 'T05 公交方向牌台原位', east: 10, north: 4.3, kind: 'origin' },
      { id: 'O06', label: 'T06 旧纸折叠坡台原位', east: 5.8, north: 5.2, kind: 'origin' },
      { id: 'D01', label: '原单·廊下西槽（T01 已实到）', east: 0, north: 0.3, kind: 'sheet' },
      { id: 'D02', label: '原单·廊下中槽', east: 2, north: 0.3, kind: 'sheet' },
      { id: 'D03', label: '原单·廊下东槽', east: 4.3, north: 0.3, kind: 'sheet' },
      { id: 'D04', label: '原单·河柳东槽', east: 8.2, north: 2.2, kind: 'sheet' },
      { id: 'D05', label: '原单·辅篷牌槽', east: 10.2, north: 3.6, kind: 'sheet' },
      { id: 'D06', label: '原单·廊北折返槽（T06 已实到）', east: 6.6, north: 4.6, kind: 'sheet' },
      { id: 'N01', label: '新单·廊上西槽', east: -0.2, north: 2.1, kind: 'candidate' },
      { id: 'N02', label: '新单·廊上中槽', east: 2.2, north: 2.1, kind: 'candidate' },
      { id: 'N03', label: '新单·廊上东槽', east: 4.4, north: 2.1, kind: 'candidate' },
      { id: 'Q01', label: '东车口借用周转空位', east: 13.2, north: 0.4, kind: 'turnover', note: '向车口管理方借用的临时周转位。' },
      { id: 'Q02', label: '西车口借用周转空位', east: -3.2, north: 0.6, kind: 'turnover', note: '西侧回车场地边角，登记为备用周转空位。' },
    ],
    current: { T01: 'D01', T02: 'O02', T03: 'O03', T04: 'O04', T05: 'O05', T06: 'D06' },
    oldMoves: [
      { id: 'N-M1', stallId: 'T01', fromSlotId: 'O01', toSlotId: 'D01', done: true },
      { id: 'N-M2', stallId: 'T02', fromSlotId: 'O02', toSlotId: 'D02', done: false },
      { id: 'N-M3', stallId: 'T03', fromSlotId: 'O03', toSlotId: 'D03', done: false },
      { id: 'N-M4', stallId: 'T04', fromSlotId: 'O04', toSlotId: 'D04', done: false },
      { id: 'N-M5', stallId: 'T05', fromSlotId: 'O05', toSlotId: 'D05', done: false },
      { id: 'N-M6', stallId: 'T06', fromSlotId: 'O06', toSlotId: 'D06', done: true },
    ],
  },
]

export function getIncidentPreset(id: string): IncidentPreset {
  return incidentPresets.find(preset => preset.id === id) ?? incidentPresets[0]
}
