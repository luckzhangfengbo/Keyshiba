/**
 * 内置角色鼠标指针套装目录。
 * 每套 15 枚 Windows 指针：11 枚静态 CUR + 4 枚动态 ANI，素材由 scripts/gen-cursor-skins.mjs 生成。
 */
export interface CursorSkinIcon {
  file: string;
  label: string;
}

export const CURSOR_SKIN_ICONS: CursorSkinIcon[] = [
  { file: 'Arrow', label: '正常选择' },
  { file: 'Help', label: '帮助选择' },
  { file: 'AppStarting', label: '后台运行' },
  { file: 'Wait', label: '忙碌' },
  { file: 'Crosshair', label: '精确选择' },
  { file: 'IBeam', label: '文本选择' },
  { file: 'NWPen', label: '手写输入' },
  { file: 'Hand', label: '链接选择' },
  { file: 'No', label: '不可用' },
  { file: 'SizeNS', label: '垂直调整' },
  { file: 'SizeWE', label: '水平调整' },
  { file: 'SizeAll', label: '移动' },
];

export type CursorSkinGroupId = 'wzry' | 'yiren' | 'nailong';

export interface CursorSkinGroup {
  id: CursorSkinGroupId;
  name: string;
}

export const CURSOR_SKIN_GROUPS: CursorSkinGroup[] = [
  { id: 'wzry', name: '王者荣耀' },
  { id: 'yiren', name: '异人之下' },
  { id: 'nailong', name: '奶龙' },
];

export interface CursorSkin {
  id: string;
  name: string;
  desc: string;
  accent: string;
  group: CursorSkinGroupId;
}

export const CURSOR_SKINS: CursorSkin[] = [
  { id: 'gongsun-li', name: '公孙离', desc: '离恨烟 Q 版 · 国风指针', accent: '#D77B8E', group: 'wzry' },
  { id: 'dongfang-yao', name: '东方曜', desc: '云上拾星 · 星月指针', accent: '#8E6AC0', group: 'wzry' },
  { id: 'sang-qi', name: '桑启', desc: '线条小狗 · 星蓝指针', accent: '#36AEE3', group: 'wzry' },
  { id: 'wang-zhaojun', name: '王昭君 1', desc: '乞巧织情 · 粉紫指针', accent: '#B46AD6', group: 'wzry' },
  { id: 'wang-zhaojun-2', name: '王昭君 2', desc: '乞巧织情 · 手绘 15 态', accent: '#B46AD6', group: 'wzry' },
  { id: 'da-qiao', name: '大乔 1', desc: '时之奇旅 · 柔粉指针', accent: '#8E9CE4', group: 'wzry' },
  { id: 'da-qiao-2', name: '大乔 2', desc: '时之奇旅 · 手绘 15 态', accent: '#8E9CE4', group: 'wzry' },
  { id: 'doria', name: '朵莉亚 1', desc: '神骥鸣幻洲 · 青金指针', accent: '#2E9C8A', group: 'wzry' },
  { id: 'doria-2', name: '朵莉亚 2', desc: '神骥鸣幻洲 · 手绘 15 态', accent: '#2E9C8A', group: 'wzry' },
  { id: 'feng-baobao-pixel', name: '冯宝宝像素', desc: '开源像素宝儿姐 · 蓝白指针', accent: '#4C7BB8', group: 'yiren' },
  { id: 'feng-baobao', name: '冯宝宝', desc: '宝儿姐 Q 版 · 蓝白指针', accent: '#4B7CB8', group: 'yiren' },
  { id: 'zhang-chulan', name: '张楚岚', desc: '阳五雷 Q 版 · 雷蓝指针', accent: '#3E7FD1', group: 'yiren' },
  { id: 'wang-ye', name: '王也', desc: '风后奇门 Q 版 · 道袍指针', accent: '#6C8AAE', group: 'yiren' },
  { id: 'zhuge-qing', name: '诸葛青', desc: '武侯奇门 Q 版 · 蓝金指针', accent: '#3C6FD1', group: 'yiren' },
  { id: 'xia-he', name: '夏禾', desc: '刮骨刀 Q 版 · 粉玫指针', accent: '#E05892', group: 'yiren' },
  { id: 'xue-fan', name: '哭坟人', desc: '担幡买水 Q 版 · 青灰指针', accent: '#5D7E7A', group: 'yiren' },
  { id: 'zhang-zhiwei', name: '老天师', desc: '金光咒 Q 版 · 鎏金指针', accent: '#C9973A', group: 'yiren' },
  { id: 'nailong', name: '奶龙', desc: '3D 奶龙 · 暖黄指针', accent: '#E9A02F', group: 'nailong' },
  { id: 'nailong-2d', name: '奶龙像素', desc: '2D 卡通 · 圆润指针', accent: '#F4A623', group: 'nailong' },
];

export function skinIconSrc(skinId: string, file: string): string {
  return `/cursor-skins/${skinId}/${file}.webp`;
}

export function findSkin(id: string): CursorSkin | undefined {
  return CURSOR_SKINS.find((s) => s.id === id);
}
