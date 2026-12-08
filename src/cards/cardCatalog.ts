import groups from './cardGroups.json';
import { releaseAsset } from '../config/releaseAssets';
import { CardCatalog, CardCatalogItem, CardRarity, CardTier, HoloCardParams, HoloCardsConfigDocument } from './types';

interface CardMetadataEntry {
  title: string;
  subtitle: string;
  themeColor: string;
}

/**
 * Card titles transcribed from the artwork.
 */
const CARD_METADATA: Record<string, CardMetadataEntry> = {
  card_01: { title: '加油呀', subtitle: '举起小爪爪，今天也元气满满！', themeColor: '#FF9E9E' },
  card_02: { title: '乖乖坐好', subtitle: '晒着暖暖日光，安心发呆一会儿。', themeColor: '#99B87A' },
  card_03: { title: '甜甜冰淇淋', subtitle: '融化在云端里的草莓香草甜梦。', themeColor: '#FFA6B8' },
  card_04: { title: '看电视', subtitle: '星夜棋盘客厅，一起追快乐魔法剧！', themeColor: '#76A6F5' },
  card_05: { title: '超开心', subtitle: '橘子气球飞起来，烦恼全都不见啦。', themeColor: '#FFA83C' },
  card_06: { title: '打招呼', subtitle: '花园微风里，向你轻轻挥手问好。', themeColor: '#88C466' },
  card_07: { title: '向前冲', subtitle: '迎着云海日出，大步向小快乐奔跑！', themeColor: '#69B8FA' },
  card_08: { title: '打瞌睡', subtitle: '月光软绵绵，做个香香的橘子美梦。', themeColor: '#A990F0' },
  card_09: { title: '转转小风车', subtitle: '风车转一圈，吹来一整天的温柔运气。', themeColor: '#8EC9B8' },
  card_10: { title: '小惊讶', subtitle: '哇！原来平凡的一天也藏着小惊喜。', themeColor: '#84A8FF' },
  card_11: { title: '哇哇大哭', subtitle: '偶尔掉点小珍珠也没关系，抱抱你。', themeColor: '#8B9AE0' },
  card_12: { title: '在想什么', subtitle: '托着小脸想啊想……晚饭吃什么好呢？', themeColor: '#FF9B48' },
  card_13: { title: '看那里', subtitle: '快看那边！天边飘来一朵小橘子云。', themeColor: '#FF9784' },
  card_14: { title: '快乐跳跳', subtitle: '跟着音乐和星光，原地轻轻蹦一下！', themeColor: '#5BA4FF' },
  card_15: { title: '好满足', subtitle: '抱紧软乎乎的云朵，心里暖融融的。', themeColor: '#FF9888' },
  card_16: { title: '送个爱心', subtitle: '眨眨眼，把双倍甜度的爱心送给你～', themeColor: '#FF86B4' },
  card_17: { title: '星愿守护者', subtitle: '把一小片星空收进了口袋。', themeColor: '#B09BFF' },
  card_18: { title: '云端探险家', subtitle: '乘上热气球，去看看云的另一边。', themeColor: '#FFAF84' },
  card_19: { title: '甜梦晚安', subtitle: '枕着星光，做个软绵绵的梦。', themeColor: '#AB98EE' },
  card_20: { title: '海洋小潜员', subtitle: '跟着小鲸鱼，潜入发光的珊瑚花园。', themeColor: '#74DDDC' },
  card_21: { title: '魔法小书友', subtitle: '翻开故事，星星正好落在这一页。', themeColor: '#B7A0F9' },
  card_22: { title: '快乐指挥家', subtitle: '小小指挥棒，让整个舞台唱起来。', themeColor: '#FFB9D1' },
  card_23: { title: '小小烘焙师', subtitle: '刚出炉的快乐，还带着一点甜香。', themeColor: '#FFA9B8' },
  card_24: { title: '惊喜礼物盒', subtitle: '解开丝带，听见星星落下的声音。', themeColor: '#F3A9FA' },
  card_25: { title: '春日花见客', subtitle: '樱枝轻拂微风，把整个春天的暖意藏进画里。', themeColor: '#FFB4D2' },
  card_26: { title: '夏夜祭典游', subtitle: '烟火绽开夏夜苍穹，灯笼长街流淌着梦的光芒。', themeColor: '#D94CEB' },
  card_27: { title: '冬雪造梦师', subtitle: '松枝落满初雪，在星光木屋里编织冬日童话。', themeColor: '#9FD4FF' },
  card_28: { title: '秋叶品茶时', subtitle: '红枫漫过木桥，一盏热茶暖透落日秋风。', themeColor: '#FF9845' },
  card_29: { title: '中秋赏月宴', subtitle: '桂香拂过银盘满月，在云端赴一场团圆星宴。', themeColor: '#FFE17A' },
  card_30: { title: '元宵灯会游', subtitle: '万盏天灯升入星河，云上楼阁照亮祈愿之夜。', themeColor: '#FFAC45' },
  card_31: { title: '端午竞舟行', subtitle: '碧波青峰溅起金浪，乘着清风破水前行！', themeColor: '#76F0D8' },
  card_32: { title: '生日许愿日', subtitle: '烛光点亮梦幻云海，把最闪亮的愿望悄悄许下。', themeColor: '#FF98D2' },
  card_33: { title: '超棒哒', subtitle: '给认真努力的自己一个大大的赞。', themeColor: '#FFD474' },
  card_34: { title: '抱抱你', subtitle: '轻轻抱一下，把温柔借给你。', themeColor: '#FF94B3' },
  card_35: { title: '吃西瓜', subtitle: '咬一口冰凉西瓜，听见夏天咔嚓一声。', themeColor: '#FF877A' },
  card_36: { title: '早安呀', subtitle: '太阳爬上窗台，新的一天开始啦。', themeColor: '#FFBC5C' },
  card_37: { title: '好期待', subtitle: '把快要发生的小惊喜悄悄数一遍。', themeColor: '#D3A4FB' },
  card_38: { title: '听音乐', subtitle: '戴上耳机，跟着喜欢的旋律慢慢摇。', themeColor: '#C696FA' },
  card_39: { title: '发呆中', subtitle: '给脑袋放个假，看云朵飘一会儿。', themeColor: '#9ED6FA' },
  card_40: { title: '认真学', subtitle: '翻过这一页，又懂了一件小事。', themeColor: '#9DB2F7' },
  card_41: { title: '伸懒腰', subtitle: '把手举得高高的，让阳光照进怀里。', themeColor: '#FFAF7F' },
  card_42: { title: '好害羞', subtitle: '脸颊红扑扑，先把笑藏在小爪后面。', themeColor: '#FFA8C3' },
  card_43: { title: '小生气', subtitle: '气鼓鼓一小会儿，再慢慢松开小爪。', themeColor: '#FF8D91' },
  card_44: { title: '下雨啦', subtitle: '撑着小黄伞，踩着雨点去散步。', themeColor: '#86CFFF' },
  card_45: { title: '小庆祝', subtitle: '给今天的小小好事送上一份礼物。', themeColor: '#F99DCB' },
  card_46: { title: '陪陪你', subtitle: '小猫睡着了，暖暖的陪伴还在。', themeColor: '#C2BD8A' },
  card_47: { title: '去玩啦', subtitle: '背上小书包，沿着花园小径出发。', themeColor: '#8DD5BD' },
  card_48: { title: '吹泡泡', subtitle: '吹一串彩虹泡泡，看它们慢慢飞远。', themeColor: '#A9BBFF' },
  card_49: { title: '星空露营记', subtitle: '围着暖暖的营火，等第一颗流星划过帐篷。', themeColor: '#FFD28F' },
  card_50: { title: '温泉泡汤日', subtitle: '在枫叶与水雾之间，把一天的疲倦泡软。', themeColor: '#FFBC8E' },
  card_51: { title: '田园小农夫', subtitle: '拔出一根大胡萝卜，把今天的收成抱得满满的。', themeColor: '#F5C879' },
  card_52: { title: '森林探险家', subtitle: '带上放大镜，和小伙伴去找树叶底下的秘密。', themeColor: '#A4E083' },
  card_53: { title: '舞台小演员', subtitle: '灯亮起来啦，唱给第一排的小兔子听。', themeColor: '#FF99DC' },
  card_54: { title: '画画小艺术家', subtitle: '在画布上点一点颜色，把晴天画下来。', themeColor: '#E7ABF8' },
  card_55: { title: '钓鱼小达人', subtitle: '浮漂轻轻一沉，湖面打开一圈亮亮的水纹。', themeColor: '#82D8FA' },
  card_56: { title: '花园下午茶', subtitle: '在玫瑰花旁坐一会儿，等红茶凉到正好。', themeColor: '#FFABC2' }
};

const configs = groups as Array<{
  tier: CardTier;
  filename: string;
  namespace: string;
  sourceFirst: number;
  first: number;
  count: number;
  wave: number;
  renderSchema: CardCatalogItem['renderSchema'];
}>;

export const CARD_COUNT = configs.reduce((total, group) => total + group.count, 0);

export function publishedCardId(index: number): string {
  return `card_${String(index).padStart(2, '0')}`;
}

function encodeSegment(seg: string): string {
  return encodeURIComponent(seg);
}

function normalizeEntryParams(raw: HoloCardParams): HoloCardParams {
  if (!raw.layers) return raw;
  return {
    ...raw,
    bgScale: raw.bgScale ?? raw.layers.bg?.scale ?? 1.0,
    subScale: raw.subScale ?? raw.layers.sub?.scale ?? 1.0,
    subOffsetX: raw.subOffsetX ?? raw.layers.sub?.offsetX ?? 0,
    subOffsetY: raw.subOffsetY ?? raw.layers.sub?.offsetY ?? 0
  };
}

export async function loadCardCatalog(baseUrl = './assets/cards', signal?: AbortSignal): Promise<CardCatalog> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const groupBase = (namespace: string) => namespace ? `${cleanBase}/${namespace}` : cleanBase;
  const documents = await Promise.all(configs.map(async ({ filename, count, namespace }) => {
    const url = releaseAsset(`${groupBase(namespace)}/${filename}`);
    const doc = await fetch(url, { signal }).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<HoloCardsConfigDocument>;
    }).catch((error: unknown) => { throw new Error(`Failed to read ${url}: ${String(error)}`, { cause: error }); });
    if (!doc?.global || doc.cards?.length !== count) throw new Error(`Invalid card config: ${filename}`);
    return doc;
  }));

  const backUrl = (doc: HoloCardsConfigDocument) => `${cleanBase}/${encodeSegment(doc.global.cardBackFile)}`;
  const cardBackThumbUrl = releaseAsset(`${cleanBase}/thumbs/card_back.webp`);

  const cards: CardCatalogItem[] = documents.flatMap((doc, group) => doc.cards.map((entry) => {
    const { tier, sourceFirst, first, count, renderSchema, namespace, wave } = configs[group];
    const folder = Number(entry.folderName);
    if (!Number.isInteger(folder) || folder < sourceFirst || folder >= sourceFirst + count) throw new Error(`Invalid folder: ${entry.folderName}`);
    const index = first + folder - sourceFirst;
    const id = publishedCardId(index);
    const folderSeg = encodeSegment(String(entry.folderName));
    const urlFor = (f?: string | null) => (f ? `${groupBase(namespace)}/${folderSeg}/${encodeSegment(f)}` : null);
    const rarity: CardRarity = tier === 'dream' ? 'UR' : tier === 'collector' ? 'XR' : 'R';

    return {
      ...entry,
      params: normalizeEntryParams(entry.params),
      ...CARD_METADATA[id],
      index, id, tier, rarity, renderSchema, wave,
      sourceRarity: entry.rarity,
      renderGlobal: doc.global,
      cardBackUrl: backUrl(doc),
      layerUrls: {
        bg: urlFor(entry.files.bg),
        sub: urlFor(entry.files.sub),
        frame: urlFor(entry.files.frame),
        foil: urlFor(entry.files.foil),
        emissive: urlFor(entry.files.emissive),
        fg: urlFor(entry.files.fg)
      },
      thumbUrl: releaseAsset(`${cleanBase}/thumbs/${id}.webp`)
    };
  }));

  const byId = new Map(cards.map((card) => [card.id, card]));
  if (byId.size !== cards.length) throw new Error('Duplicate published card ID');

  return {
    schemaVersion: documents[0].schemaVersion,
    global: documents[0].global,
    cardBackUrl: backUrl(documents[0]),
    cardBackThumbUrl,
    cards,
    byId
  };
}
