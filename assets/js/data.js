"use strict";
/* assets/js/data.js — 任務二十三純搬家拆分（原 index.html 單檔逐字搬移，零數值/邏輯修改）
   職責：靜態資料 ARCHETYPES/ITEMS/ITEM_CATS/REC_ORDER/SKILL_TAGS/AI_SKILL_ORDER/isMeleeLike（純宣告） */
/* ---------- 裝備（13 散件＋35 大裝合成，欄位上限 6） ----------
   效果類型參考常見 MOBA 裝備：物攻/攻速/暴擊/吸血/物穿、法強/法穿/冷卻/回魔、
   生命/物防/魔防/移速、治療護盾強化，及普攻附傷、技能緩速、低血護盾、重傷、擊殺回復、法術吸血 */
var MAX_ITEMS = 6;
var ITEM_CATS = ["全部", "散件", "物理", "法術", "防禦", "移速"];
/* 任務三十七：僅保留物理 14／魔攻 9／防禦 7／鞋 5 共 35 件大裝與
   合成所需 13 件散件（未被新裝引用的散件一併移除）。
   recipe 3 散件（5 雙鞋維持 2 散件）、總價高於散件和＝合成費；持有散件依 getItemPurchaseInfo 折抵。
   apply 只寫 bonus 欄位（不直接加 hp/mp），購買/合成後由 recalcHeroItems
   歸零重套並以比例維持 HP/MP。移速為固定值 bonusSpeedFlat，
   防禦/攻速/暴擊/穿透/吸血/CDR 為小數。 */
var ITEMS = [
  /* 散件 tier 1 */
  { id: "c_sword",  tier: 1, cat: "散件", icon: "⚔️", name: "長劍",     shortTag: "攻擊強化", price: 350, fit: "物理", desc: "攻擊力 +60。", apply: function (h) { h.bonusAd += 60; } },
  { id: "c_dagger", tier: 1, cat: "散件", icon: "🗡️", name: "疾風匕首", shortTag: "攻速加成", price: 350, fit: "物理", desc: "攻擊速度 +18%。", apply: function (h) { h.bonusAtkSpd += 0.18; } },
  { id: "c_cloak",  tier: 1, cat: "散件", icon: "🎯", name: "暴擊斗篷", shortTag: "暴擊機率", price: 450, fit: "物理", desc: "暴擊率 +14%（暴擊造成 155% 傷害）。", apply: function (h) { h.bonusCrit += 0.14; } },
  { id: "c_tome",   tier: 1, cat: "散件", icon: "📖", name: "增幅典籍", shortTag: "法術強度", price: 400, fit: "法師", desc: "法術強度 +66。", apply: function (h) { h.bonusAp += 66; } },
  { id: "c_charm",  tier: 1, cat: "散件", icon: "💧", name: "魔力護符", shortTag: "魔力冷卻", price: 350, fit: "法師/輔助", desc: "最大魔力 +140，冷卻縮減 +6%。", apply: function (h) { h.bonusMp += 140; h.bonusCdr += 0.06; } },
  { id: "c_ruby",   tier: 1, cat: "散件", icon: "❤️", name: "紅寶石",   shortTag: "生命上限", price: 400, fit: "通用", desc: "最大生命 +660。", apply: function (h) { h.bonusHp += 660; } },
  { id: "c_cloth",  tier: 1, cat: "散件", icon: "🛡️", name: "布甲",     shortTag: "物理防禦", price: 350, fit: "防禦", desc: "物理減傷 +6%。", apply: function (h) { h.bonusArmor += 0.06; } },
  { id: "c_mantle", tier: 1, cat: "散件", icon: "🔮", name: "抗魔斗篷", shortTag: "魔法防禦", price: 350, fit: "防禦", desc: "魔法減傷 +6%。", apply: function (h) { h.bonusMr += 0.06; } },
  { id: "c_boots",  tier: 1, cat: "散件", icon: "👟", name: "疾行草鞋", shortTag: "基礎移速", price: 300, fit: "通用", bootsSpeed: 22, desc: "移動速度 +22（同名鞋子移速不疊加）。", apply: function () {} },
  /* 吸血／魔吸／固定穿透散件（固定穿透以防禦點計，見 combat effectiveReduction） */
  { id: "c_vamp",   tier: 1, cat: "散件", icon: "🩸", name: "吸血小刃", shortTag: "普攻吸血", price: 420, fit: "物理", desc: "普攻吸血 +6%。", apply: function (h) { h.lifesteal += 0.06; } },
  { id: "c_spellvamp", tier: 1, cat: "散件", icon: "💜", name: "魔吸寶石", shortTag: "法術吸血", price: 420, fit: "法師", desc: "法術吸血 +6%（技能傷害的一部分轉為回復）。", apply: function (h) { h.spellVamp += 0.06; } },
  { id: "c_pen",    tier: 1, cat: "散件", icon: "🔪", name: "穿透匕首", shortTag: "固定物穿", price: 420, fit: "物理", desc: "固定物理穿透 +10（先算百分比物穿、再扣固定穿透）。", apply: function (h) { h.flatArmorPen += 10; } },
  { id: "c_mpen",   tier: 1, cat: "散件", icon: "💠", name: "法穿碎片", shortTag: "固定魔穿", price: 420, fit: "法師", desc: "固定魔法穿透 +10（先算百分比魔穿、再扣固定穿透）。", apply: function (h) { h.flatMagicPen += 10; } },
  /* ===== 物理 14 =====
     任務五十二：大裝可重複購買（基礎屬性疊加），唯一被動（applyUnique／bootsSpeed／hasItem）
     同名／同類不疊加；重傷（拘魂刀/拘魂錄）共用 healCutUntil 刷新不疊、緩速取較強者、百分比穿透與韌性有總上限。 */
  { id: "steel_spear", tier: 2, recipe: ["c_sword", "c_ruby", "c_charm"], cat: "物理", icon: "🔱", name: "鋼鐵長槍", shortTag: "破甲疊層", price: 2150, fit: "鬥士/刺客", desc: "攻擊力 +135，冷卻縮減 +10%，最大生命 +750。被動：固定物理穿透 +45；物理傷害命中敵方英雄使其物防降低 3.5%（持續 3 秒，最多 5 層、共 -17.5%，命中刷新）。", apply: function (h) { h.bonusAd += 135; h.bonusCdr += 0.10; h.bonusHp += 750; }, applyUnique: function (h) { h.flatArmorPen += 45; } },
  { id: "dragon_sword", tier: 2, recipe: ["c_sword", "c_dagger", "c_vamp"], cat: "物理", icon: "🐉", name: "龍骨劍", shortTag: "當前生命", price: 2050, fit: "射手/鬥士", desc: "攻擊力 +90，攻擊速度 +20%，普攻吸血 +8%。被動：普攻命中附帶目標當前生命 2.5% 物理傷害（內建冷卻 0.3 秒；對小兵/野怪單次上限 240）。", apply: function (h) { h.bonusAd += 90; h.bonusAtkSpd += 0.20; h.lifesteal += 0.08; } },
  { id: "holy_sword", tier: 2, recipe: ["c_sword", "c_cloak", "c_sword"], cat: "物理", icon: "✨", name: "聖劍", shortTag: "暴擊爆發", price: 2350, fit: "射手", desc: "攻擊力 +156，暴擊率 +20%，暴擊傷害 +10%（暴擊造成 165% 傷害）。被動：暴擊時移速 +12%（持續 1.2 秒）。", apply: function (h) { h.bonusAd += 156; h.bonusCrit += 0.20; }, applyUnique: function (h) { h.bonusCritDmg += 0.10; } },
  { id: "muramasa", tier: 2, recipe: ["c_sword", "c_pen", "c_ruby"], cat: "物理", icon: "🗡️", name: "天叢雲", shortTag: "百分比物穿", price: 2200, fit: "刺客/鬥士", desc: "攻擊力 +132，冷卻縮減 +10%，最大生命 +600。被動：百分比物理穿透 +22%（先算百分比、再扣固定穿透）。", apply: function (h) { h.bonusAd += 132; h.bonusCdr += 0.10; h.bonusHp += 600; }, applyUnique: function (h) { h.armorPen += 0.22; } },
  { id: "satan", tier: 2, recipe: ["c_vamp", "c_ruby", "c_sword"], cat: "物理", icon: "😈", name: "撒旦", shortTag: "吸血續航", price: 2250, fit: "鬥士/射手", desc: "攻擊力 +96，普攻吸血 +22%。", apply: function (h) { h.bonusAd += 96; h.lifesteal += 0.22; } },
  { id: "omni_weapon", tier: 2, recipe: ["c_dagger", "c_charm", "c_sword"], cat: "物理", icon: "🌐", name: "全能武器", shortTag: "技能普攻", price: 2150, fit: "刺客/鬥士", desc: "攻擊力 +120，攻擊速度 +15%，冷卻縮減 +10%，最大生命 +750。被動：施放技能後下次普攻命中額外造成 0.36 攻擊力物理傷害（內建冷卻 1.5 秒）。", apply: function (h) { h.bonusAd += 120; h.bonusAtkSpd += 0.15; h.bonusCdr += 0.10; h.bonusHp += 750; } },
  { id: "hurricane", tier: 2, recipe: ["c_dagger", "c_cloak", "c_dagger"], cat: "物理", icon: "🌪️", name: "颶風雙刀", shortTag: "暴擊韌性", price: 2050, fit: "射手", desc: "攻擊速度 +20%，暴擊率 +15%，移動速度 +6%。被動：暴擊時獲得 25% 韌性（持續 2 秒；韌性總上限 40%）。", apply: function (h) { h.bonusAtkSpd += 0.20; h.bonusCrit += 0.15; h.bonusSpeed += 0.06; } },
  { id: "king_sword", tier: 2, recipe: ["c_sword", "c_sword", "c_charm"], cat: "物理", icon: "👑", name: "王者之劍", shortTag: "斬殺增傷", price: 2800, fit: "刺客/射手", desc: "攻擊力 +264。被動：對生命低於 50% 的敵人造成額外 12% 傷害（對建築不生效）。", apply: function (h) { h.bonusAd += 264; } },
  { id: "fury_hammer", tier: 2, recipe: ["c_dagger", "c_cloak", "c_dagger"], cat: "物理", icon: "🔨", name: "炎怒之錘", shortTag: "普攻疊速", price: 1950, fit: "射手/鬥士", desc: "攻擊速度 +25%，暴擊率 +15%，移動速度 +5%。被動：每次普攻命中攻速 +5%（最多 5 層、共 +25%，每層持續 2 秒、命中刷新）。", apply: function (h) { h.bonusAtkSpd += 0.25; h.bonusCrit += 0.15; h.bonusSpeed += 0.05; } },
  { id: "break_spear", tier: 2, recipe: ["c_sword", "c_pen", "c_sword"], cat: "物理", icon: "🏹", name: "破陣戰矛", shortTag: "固定物穿", price: 2250, fit: "刺客", desc: "攻擊力 +165。被動：固定物理穿透 +90（先算百分比物穿、再扣固定穿透）；脫戰 4 秒後獲得 +8% 移動速度。", apply: function (h) { h.bonusAd += 165; }, applyUnique: function (h) { h.flatArmorPen += 90; } },
  { id: "morning_bow", tier: 2, recipe: ["c_dagger", "c_cloak", "c_sword"], cat: "物理", icon: "🌅", name: "晨星之弓", shortTag: "遠程附傷", price: 2300, fit: "遠程射手", desc: "攻擊力 +126，攻擊速度 +15%，暴擊率 +15%。被動：僅遠程英雄（基礎射程 ≥150）生效——普攻附帶 36 物理傷害、百分比物理穿透 +15%。", apply: function (h) { h.bonusAd += 126; h.bonusAtkSpd += 0.15; h.bonusCrit += 0.15; }, applyUnique: function (h) { if (ARCHETYPES[h.archetype] && ARCHETYPES[h.archetype].range >= 150) h.armorPen += 0.15; } },
  { id: "demon_slash", tier: 2, recipe: ["c_sword", "c_mantle", "c_dagger"], cat: "物理", icon: "🛡️", name: "御魔斬", shortTag: "低血魔盾", price: 2150, fit: "鬥士/射手", desc: "攻擊力 +150，攻擊速度 +15%，魔法減傷 +14%。被動：生命低於 40% 時獲得 480 + 0.70 攻擊力魔法吸收護盾（持續 3 秒，冷卻 75 秒）。", apply: function (h) { h.bonusAd += 150; h.bonusAtkSpd += 0.15; h.bonusMr += 0.14; } },
  { id: "soul_blade", tier: 2, recipe: ["c_sword", "c_ruby", "c_charm"], cat: "物理", icon: "🩸", name: "拘魂刀", shortTag: "重傷克制", price: 2100, fit: "打回復型對手", desc: "攻擊力 +150，冷卻縮減 +10%，最大生命 +750。被動【重傷】：普攻或技能命中敵方英雄使其治療與回血效果降低 40%（持續 3 秒，與其他重傷刷新不疊加）。", apply: function (h) { h.bonusAd += 150; h.bonusCdr += 0.10; h.bonusHp += 750; } },
  { id: "death_scythe", tier: 2, recipe: ["c_sword", "c_ruby", "c_dagger"], cat: "物理", icon: "💀", name: "死神鐮刀", shortTag: "致命保命", price: 2400, fit: "刺客/射手", desc: "攻擊力 +132，攻擊速度 +15%，最大生命 +840。被動：受到致命傷害時以 1 點生命存活並無敵 1 秒（免疫傷害與控制，冷卻 120 秒），觸發時移速 +15%（持續 1 秒）。", apply: function (h) { h.bonusAd += 132; h.bonusAtkSpd += 0.15; h.bonusHp += 840; } },
  /* ===== 魔攻 9 ===== */
  { id: "burst_staff", tier: 2, recipe: ["c_tome", "c_ruby", "c_tome"], cat: "法術", icon: "💥", name: "爆裂法杖", shortTag: "技能爆炸", price: 2250, fit: "法師", desc: "法術強度 +285，最大生命 +450。被動：技能命中敵方單位時於目標周圍半徑 85 爆炸，造成 105 + 0.18 法術強度魔法傷害（內建冷卻 5 秒）。", apply: function (h) { h.bonusAp += 285; h.bonusHp += 450; } },
  { id: "crown", tier: 2, recipe: ["c_tome", "c_tome", "c_tome"], cat: "法術", icon: "👑", name: "皇冠", shortTag: "總法強", price: 2500, fit: "法師", desc: "法術強度 +345。被動：總法術強度提升 18%。", apply: function (h) { h.bonusAp += 345; }, applyUnique: function (h) { h.apPct += 0.18; } },
  { id: "life_staff", tier: 2, recipe: ["c_spellvamp", "c_ruby", "c_tome"], cat: "法術", icon: "🌿", name: "生命法杖", shortTag: "低血魔吸", price: 2200, fit: "法師", desc: "法術強度 +195，法術吸血 +16%，最大生命 +900，冷卻縮減 +10%。被動：自身生命低於 50% 時，額外獲得 +10% 法術吸血。", apply: function (h) { h.bonusAp += 195; h.spellVamp += 0.16; h.bonusHp += 900; h.bonusCdr += 0.10; } },
  { id: "frostheart", tier: 2, recipe: ["c_tome", "c_ruby", "c_tome"], cat: "法術", icon: "🧊", name: "寒心", shortTag: "技能減速", price: 2150, fit: "法師/輔助", desc: "法術強度 +210，最大生命 +960。被動：技能命中敵方英雄附加 20% 減速（持續 1.5 秒，刷新不疊加；對小兵減速減半）。", apply: function (h) { h.bonusAp += 210; h.bonusHp += 960; } },
  { id: "demon_smile", tier: 2, recipe: ["c_tome", "c_ruby", "c_tome"], cat: "法術", icon: "😈", name: "惡魔的微笑", shortTag: "持續灼燒", price: 2250, fit: "法師", desc: "法術強度 +276，最大生命 +750。被動：技能命中敵方單位後，3 秒內每秒造成目標當前生命 2% 的魔法傷害（對小兵/野怪上限 180/秒，刷新時間、不疊層）。", apply: function (h) { h.bonusAp += 276; h.bonusHp += 750; } },
  { id: "holy_codex", tier: 2, recipe: ["c_tome", "c_charm", "c_tome"], cat: "法術", icon: "📜", name: "神聖法典", shortTag: "攻防法強", price: 2550, fit: "法師", desc: "法術強度 +480，冷卻縮減 +10%。被動：每 300 法術強度提供 0.5% 造成傷害提升與 0.5% 受到傷害減免（各上限 3.5%）。", apply: function (h) { h.bonusAp += 480; h.bonusCdr += 0.10; } },
  { id: "extreme_cold", tier: 2, recipe: ["c_tome", "c_ruby", "c_charm"], cat: "法術", icon: "🥶", name: "極寒", shortTag: "法強雙防", price: 2300, fit: "法師/輔助", desc: "法術強度 +180，最大生命 +960，冷卻縮減 +10%。被動：每 300 法術強度提供 5% 額外物理減傷與 5% 額外魔法減傷（各上限 15%）。", apply: function (h) { h.bonusAp += 180; h.bonusHp += 960; h.bonusCdr += 0.10; } },
  { id: "soul_record", tier: 2, recipe: ["c_tome", "c_ruby", "c_charm"], cat: "法術", icon: "📕", name: "拘魂錄", shortTag: "重傷克制", price: 2100, fit: "法師/輔助", desc: "法術強度 +210，冷卻縮減 +10%，最大生命 +750。被動【重傷】：普攻或技能命中敵方英雄使其治療與回血效果降低 40%（持續 3 秒，與其他重傷刷新不疊加）。", apply: function (h) { h.bonusAp += 210; h.bonusCdr += 0.10; h.bonusHp += 750; } },
  { id: "chaos", tier: 2, recipe: ["c_tome", "c_mpen", "c_tome"], cat: "法術", icon: "🌀", name: "混沌", shortTag: "百分比魔穿", price: 2400, fit: "法師打坦克", desc: "法術強度 +285。被動：百分比魔法穿透 +32%（先算百分比、再扣固定穿透）。", apply: function (h) { h.bonusAp += 285; }, applyUnique: function (h) { h.magicPen += 0.32; } },
  { id: "blessing_staff", tier: 2, recipe: ["c_tome", "c_ruby", "c_charm"], cat: "法術", icon: "🪄", name: "祝福權杖", shortTag: "治療增幅", price: 2000, fit: "輔助/法師", desc: "法術強度 +180，最大生命 +750，冷卻縮減 +15%。被動：自身施放的治療與護盾效果 +15%；對友方英雄施加治療或護盾時，使自己與該友方獲得 +20% 攻速與 +10% 移速（持續 3 秒，刷新不疊加）。", apply: function (h) { h.bonusAp += 180; h.bonusHp += 750; h.bonusCdr += 0.15; } },
  /* ===== 防禦 7 ===== */
  { id: "flame_armor", tier: 2, recipe: ["c_cloth", "c_ruby", "c_ruby"], cat: "防禦", icon: "🔥", name: "炎魔戰甲", shortTag: "灼燒光環", price: 2100, fit: "坦克/鬥士", desc: "最大生命 +1260，物理減傷 +14%。被動：每 0.5 秒對周圍 135 內敵方單位造成自身最大生命 0.85% 魔法傷害（對小兵/野怪單次上限 105）。", apply: function (h) { h.bonusHp += 1260; h.bonusArmor += 0.14; } },
  { id: "guard_shield", tier: 2, recipe: ["c_cloth", "c_ruby", "c_cloth"], cat: "防禦", icon: "🛡️", name: "護衛軍戰盾", shortTag: "反爆擊", price: 2050, fit: "坦克", desc: "最大生命 +750，物理減傷 +20%。被動：受到暴擊時，該次傷害降低 22%。", apply: function (h) { h.bonusHp += 750; h.bonusArmor += 0.20; } },
  { id: "paladin_shield", tier: 2, recipe: ["c_cloth", "c_charm", "c_ruby"], cat: "防禦", icon: "⚜️", name: "聖騎戰盾", shortTag: "攻速光環", price: 2150, fit: "坦克/輔助", desc: "物理減傷 +22%，冷卻縮減 +10%。被動光環：周圍 180 內敵方單位攻速降低 16%。", apply: function (h) { h.bonusArmor += 0.22; h.bonusCdr += 0.10; } },
  { id: "fairy_pendant", tier: 2, recipe: ["c_mantle", "c_ruby", "c_mantle"], cat: "防禦", icon: "🧚", name: "仙靈吊綴", shortTag: "脫戰魔盾", price: 2100, fit: "法師/輔助", desc: "最大生命 +960，魔法減傷 +17%。被動：脫戰 4 秒後獲得 450 + 10% 最大生命魔法吸收護盾（持續 5 秒）。", apply: function (h) { h.bonusHp += 960; h.bonusMr += 0.17; } },
  { id: "nirvana", tier: 2, recipe: ["c_cloth", "c_mantle", "c_ruby"], cat: "防禦", icon: "🪷", name: "涅槃", shortTag: "原地復活", price: 2400, fit: "通用保命", desc: "最大生命 +960，物理減傷 +10%，魔法減傷 +10%。被動：受到致命傷害時於原地進入 2 秒復活吟唱（含 1 秒停滯保護），以 45% 生命復活（冷卻 150 秒；整場最多觸發 2 次）。", apply: function (h) { h.bonusHp += 960; h.bonusArmor += 0.10; h.bonusMr += 0.10; } },
  { id: "longevity", tier: 2, recipe: ["c_ruby", "c_ruby", "c_cloth"], cat: "防禦", icon: "🌳", name: "長生", shortTag: "生命回復", price: 2300, fit: "坦克/鬥士", desc: "最大生命 +1380，物理減傷 +8%，魔法減傷 +8%。被動：脫戰 4 秒後每秒回復 3.2% 最大生命；戰鬥中每秒回復 0.8% 最大生命（受重傷影響）。", apply: function (h) { h.bonusHp += 1380; h.bonusArmor += 0.08; h.bonusMr += 0.08; } },
  { id: "thornmail", tier: 2, recipe: ["c_cloth", "c_ruby", "c_cloth"], cat: "防禦", icon: "🌵", name: "反甲", shortTag: "真傷反彈", price: 2150, fit: "坦克", desc: "物理減傷 +26%。被動：受到物理傷害時將 8% 傷害以真實傷害反彈給攻擊者（僅對英雄生效）。", apply: function (h) { h.bonusArmor += 0.26; } },
  { id: "druid_armor", tier: 2, recipe: ["c_ruby", "c_mantle", "c_ruby"], cat: "防禦", icon: "🍃", name: "德魯伊戰甲", shortTag: "受擊回血", price: 2150, fit: "坦克/鬥士", desc: "最大生命 +1200，魔法減傷 +18%，移動速度 +5%。被動：受到敵方英雄傷害時，在 2 秒內持續回復 6% 最大生命（冷卻 8 秒，受重傷影響）。", apply: function (h) { h.bonusHp += 1200; h.bonusMr += 0.18; h.bonusSpeed += 0.05; } },
  { id: "aegis_emblem", tier: 2, recipe: ["c_cloth", "c_mantle", "c_charm"], cat: "防禦", icon: "🔰", name: "庇護聖徽", shortTag: "友軍雙防", price: 2000, fit: "坦克/輔助", desc: "最大生命 +1050，物理減傷 +12%，魔法減傷 +12%，冷卻縮減 +10%。被動光環（不疊加）：使周圍 380 內其他友方英雄獲得 +8% 物理減傷與 +8% 魔法減傷。", apply: function (h) { h.bonusHp += 1050; h.bonusArmor += 0.12; h.bonusMr += 0.12; h.bonusCdr += 0.10; } },
  /* ===== 鞋 5（移速 +22，所有鞋子共用唯一移速上限） ===== */
  { id: "armor_boots", tier: 2, recipe: ["c_boots", "c_cloth"], cat: "移速", icon: "🥾", name: "物防鞋", shortTag: "物防減傷", price: 950, fit: "對物理對手", bootsSpeed: 22, desc: "移動速度 +22，物理減傷 +12%。被動：受到的物理普攻傷害降低 10%。", apply: function (h) { h.bonusArmor += 0.12; } },
  { id: "mr_boots", tier: 2, recipe: ["c_boots", "c_mantle"], cat: "移速", icon: "👢", name: "魔防鞋", shortTag: "魔防韌性", price: 950, fit: "對法師/控制", bootsSpeed: 22, desc: "移動速度 +22，魔法減傷 +12%。被動：韌性 +25%（降低暈眩、睡眠、緩速持續時間；韌性總上限 40%）。", apply: function (h) { h.bonusMr += 0.12; }, applyUnique: function (h) { h.bonusTenacity += 0.25; } },
  { id: "cdr_boots", tier: 2, recipe: ["c_boots", "c_charm"], cat: "移速", icon: "🥿", name: "冷卻鞋", shortTag: "移速冷卻", price: 900, fit: "通用", bootsSpeed: 22, desc: "移動速度 +22，冷卻縮減 +12%。", apply: function (h) { h.bonusCdr += 0.12; } },
  { id: "mpen_boots", tier: 2, recipe: ["c_boots", "c_mpen"], cat: "移速", icon: "👠", name: "魔穿鞋", shortTag: "固定魔穿", price: 1000, fit: "法師", bootsSpeed: 22, desc: "移動速度 +22，法術強度 +90。被動：固定魔法穿透 +60（先算百分比魔穿、再扣固定穿透）。", apply: function (h) { h.bonusAp += 90; }, applyUnique: function (h) { h.flatMagicPen += 60; } },
  { id: "atkspd_boots", tier: 2, recipe: ["c_boots", "c_dagger"], cat: "移速", icon: "👟", name: "攻速鞋", shortTag: "移速攻速", price: 950, fit: "射手/鬥士", bootsSpeed: 22, desc: "移動速度 +22，攻擊速度 +18%。", apply: function (h) { h.bonusAtkSpd += 0.18; } }

];
var REC_ORDER = {
  // 任務三十七：射手攻速/暴擊/穿甲、刺客冷卻鞋/穿甲/全能/王者/保命、戰士半肉/續航/抗性、
  // 坦克防禦/鞋、法師與碧姬法強/法穿/功能（前段為核心 6 件、後段為備選）
  ranged: ["atkspd_boots", "dragon_sword", "holy_sword", "hurricane", "morning_bow", "death_scythe", "king_sword", "steel_spear", "soul_blade", "demon_slash", "fury_hammer"],
  melee: ["mr_boots", "steel_spear", "omni_weapon", "satan", "flame_armor", "nirvana", "death_scythe", "soul_blade", "guard_shield", "king_sword", "longevity"],
  mage: ["mpen_boots", "burst_staff", "crown", "chaos", "holy_codex", "nirvana", "demon_smile", "frostheart", "life_staff", "extreme_cold", "soul_record"],
  tank: ["mr_boots", "aegis_emblem", "flame_armor", "paladin_shield", "longevity", "nirvana", "fairy_pendant", "druid_armor", "guard_shield", "thornmail", "armor_boots"],
  assassin: ["cdr_boots", "break_spear", "omni_weapon", "king_sword", "muramasa", "death_scythe", "steel_spear", "soul_blade", "satan"],
  kong: ["mr_boots", "flame_armor", "steel_spear", "paladin_shield", "longevity", "nirvana", "fairy_pendant", "druid_armor", "guard_shield", "thornmail", "satan", "death_scythe"],
  peach: ["cdr_boots", "blessing_staff", "frostheart", "extreme_cold", "aegis_emblem", "nirvana", "life_staff", "fairy_pendant", "burst_staff", "demon_smile", "soul_record", "paladin_shield", "longevity"],
  samus: ["mpen_boots", "burst_staff", "demon_smile", "crown", "chaos", "nirvana", "life_staff", "holy_codex", "frostheart", "soul_record"],
  fox: ["atkspd_boots", "holy_sword", "hurricane", "morning_bow", "king_sword", "death_scythe", "dragon_sword", "omni_weapon", "fury_hammer"],
  sheik: ["cdr_boots", "break_spear", "omni_weapon", "king_sword", "muramasa", "death_scythe", "steel_spear", "soul_blade", "satan"]
};
/* ---------- 角色與技能定義（10 隻：射手 / 鬥士 / 法師 / 坦克輔助 / 刺客 / 森喜鋼 / 碧姬公主 / 薩姆斯 / 火狐 / 希克） ---------- */
var ARCHETYPES = {
  ranged: {
    // 任務九重設計：純普攻核心（高攻速、普攻強化、走位拉打；技能全服務普攻）
    id: "ranged", role: "遠程射手", buildRole: "marksman", threatTags: ["crit"], blueName: "蒼藍遊俠", redName: "緋紅遊俠", icon: "🏹",
    hp: 3285, hpGrowth: 318, mp: 450, mpGrowth: 51, ad: 183, adGrowth: 21, ap: 0, apGrowth: 0,//v1.2 任務 6 數值放大
    // 任務二十四 1 等平衡：攻速 1.18->1.05、AD 68->62、AD 成長 8.5->9.0（後期持平）
    atkSpd: 1.05, speed: 206, range: 230, armor: 0.04, armorGrowth: 0.005, mr: 0.05, mrGrowth: 0.005, dashDist: 135, basicType: "phys",
    passive: { name: "疾風連射", icon: "🏹", desc: "普攻命中疊加 1 層專注（上限 5 層，3.5 秒），每層攻速 +3%。" },
    skills: {
      q: { name: "疾射連弩", icon: "🎯", cd: 4.8, mana: 35, aim: "self", aimRadius: 80,
           desc: "3.5 秒內攻速提升（13%~25%），普攻附帶 18 + 0.08 AD 物理傷害。" },
      w: { name: "破甲箭矢", icon: "🏹", cd: 7.0, mana: 40, aim: "line", aimLength: 340,
           desc: "射出破甲箭造成物理傷害，命中目標 3 秒內受你的普攻傷害 +15%。" },
      e: { name: "靈巧翻滾", icon: "💨", cd: 7.4, mana: 35, aim: "dash",
           desc: "朝指定方向靈巧翻滾位移。" },
      r: { name: "狂熱齊射", icon: "🔥", cd: 42,  mana: 90, aim: "self", aimRadius: 90,
           desc: "5 秒內攻速 +20%、普攻射程 +35、普攻傷害 1.06 倍。" }
    }
  },
  melee: {
    // 任務九重設計：技能連段銜接（E 附標記 → Q 定身 → 普攻/W → R 收尾）
    id: "melee", role: "近戰鬥士", buildRole: "fighter", threatTags: [], blueName: "蒼藍劍士", redName: "緋紅劍士", icon: "🗡️",
    hp: 3500, hpGrowth: 330, mp: 450, mpGrowth: 51, ad: 198, adGrowth: 24, ap: 0, apGrowth: 0,
    atkSpd: 0.96, speed: 211, range: 86, armor: 0.13, armorGrowth: 0.007, mr: 0.08, mrGrowth: 0.006, dashDist: 155, basicType: "phys",
    passive: { name: "連斬劍意", icon: "⚔️", desc: "施放技能後 4 秒內下次普攻回復 55 + 0.17 AD 生命並使 Q 冷卻 -0.7 秒（內建冷卻 2.5 秒）。" },
    skills: {
      q: { name: "斷空斬",   icon: "🌙", cd: 4.6, mana: 28, aim: "fan", aimRadius: 150,
           desc: "扇形斬擊附帶目標最大生命 2.2% 物理傷害；命中帶標記目標額外定身 0.5 秒。" },
      w: { name: "震地裂斬", icon: "💥", cd: 8.5, mana: 38, aim: "self", aimRadius: 145,
           desc: "震擊周圍敵人緩速 40%（1.5 秒）並附帶標記，自身獲得護盾（1.8 秒）。" },
      e: { name: "影襲突進", icon: "⚡", cd: 7,   mana: 30, aim: "dash",
           desc: "突進並緩速路徑敵人 25% 且附標記，下次 Q 或普攻傷害 +20%。" },
      r: { name: "千刃連擊", icon: "🌀", cd: 44,  mana: 85, aim: "self", aimRadius: 190,
           desc: "0.40 秒前搖後連斬周圍敵人並附帶 4.5% 最大生命物理傷害，對受控/緩速目標 +15%。" }
    }
  },
  mage: {
    // 任務六十八：秘法師(mage)重做為「莉安格」（永久被動疊 AP、Q 延遲法陣、W 暈眩法球、E 破盾反噬、R 超遠轟炸）
    id: "mage", role: "爆發法師", buildRole: "mage", threatTags: ["ap", "ap_burst"], blueName: "蒼藍莉安格", redName: "緋紅莉安格", icon: "✨",
    hp: 3400, hpGrowth: 324, mp: 645, mpGrowth: 72, ad: 108, adGrowth: 9, ap: 204, apGrowth: 28,
    atkSpd: 0.85, speed: 204, range: 240, armor: 0.08, armorGrowth: 0.005, mr: 0.07, mrGrowth: 0.005, dashDist: 150, basicType: "phys",
    passive: { name: "秘法蓄積", icon: "✨", desc: "技能命中敵方英雄永久 +3 AP（冷卻 4 秒），擊殺英雄額外 +9 AP。" },
    skills: {
      q: { name: "星芒衝擊", icon: "✨", cd: 4.5, mana: 40, aim: "area", aimRadius: 75, castRange: 305,
           desc: "指定區域經 0.34 秒預警後降下星芒，造成 345 + 0.72 AP 魔法傷害。" },
      w: { name: "曜光法球", icon: "🔮", cd: 8.0, mana: 50, aim: "line", aimLength: 340, aimRadius: 60,
           desc: "擲出法球命中或至終點爆開，造成 225 + 0.55 AP 魔法傷害並暈眩 0.90 秒。" },
      e: { name: "秘能反噬", icon: "🛡️", cd: 8.5, mana: 45, aim: "self", aimRadius: 155,
           desc: "獲得 315 + 0.55 AP 護盾（3 秒），被擊破時周圍造成 285 + 0.68 AP 法傷並緩速 20%。" },
      r: { name: "終焉天罰", icon: "💥", cd: 42,  mana: 90, aim: "area", aimRadius: 155, castRange: 420,
           desc: "遠距指定大範圍區域經 0.72 秒預警後轟炸，造成 660 + 1.15 AP 魔法傷害。" }
    }
  },
  tank: {
    // 任務六十七/六十八：守護者(tank)重做為鉤子角「布里克」，Q 312、E 近身暈眩、R 135
    id: "tank", role: "開戰鉤手", buildRole: "tank", threatTags: ["tank"], blueName: "蒼藍布里克", redName: "緋紅布里克", icon: "🪝",
    hp: 4250, hpGrowth: 385, mp: 495, mpGrowth: 51, ad: 138, adGrowth: 15, ap: 90, apGrowth: 12,
    atkSpd: 0.88, speed: 207, range: 80, armor: 0.17, armorGrowth: 0.008, mr: 0.14, mrGrowth: 0.007, dashDist: 140, basicType: "phys",
    passive: { name: "能量力場", icon: "⚡", desc: "生命低於 30% 時自動獲得 240 + 13% 最大生命護盾（3.5 秒，冷卻 45 秒）。" },
    skills: {
      q: { name: "重力鐵鉤", icon: "🪝", cd: 9.5,  mana: 55, aim: "line", aimLength: 312,
           desc: "發射飛爪拉回第一個敵人，造成 192 + 0.50 AD + 0.42 AP 法傷並暈眩 0.45 秒。" },
      w: { name: "超頻推進", icon: "⚡", cd: 10.5, mana: 35, aim: "self", aimRadius: 110,
           desc: "2.5 秒內移速 +10% 並獲得 210 + 6% 最大生命護盾。" },
      e: { name: "震地重擊", icon: "💥", cd: 7.5,  mana: 35, aim: "line", aimLength: 55, aimRadius: 90,
           desc: "0.22 秒蓄力後重擊前方範圍，造成 162 + 0.50 AD 物理傷害並暈眩 0.85 秒。" },
      r: { name: "磁力漩渦", icon: "🌀", cd: 48,   mana: 85, aim: "fan", aimRadius: 175,
           desc: "獲盾並於 0.45 秒預警後在前方扇形吟唱 1.8 秒，持續法傷、暈眩並牽引敵人。" }
    }
  },
  assassin: {
    // 任務六十六：影刃重做為類犽凝雙刃刺客/鬥士技能組
    id: "assassin", role: "雙刃刺客", buildRole: "assassin", threatTags: [], blueName: "蒼藍影刃", redName: "緋紅影刃", icon: "⚔️",
    hp: 3195, hpGrowth: 330, mp: 450, mpGrowth: 45, ad: 174, adGrowth: 22, ap: 0, apGrowth: 0,//v1.2 任務 6 數值放大
    atkSpd: 1.04, speed: 216, range: 90, armor: 0.09, armorGrowth: 0.006, mr: 0.07, mrGrowth: 0.006, dashDist: 165, basicType: "phys",
    passive: { name: "雙刃", icon: "⚔️", desc: "暴擊率 +10%，每第 2 次普攻額外造成 60 + 0.28 AD 魔法傷害。" },
    skills: {
      q: { name: "鋼鐵風暴", icon: "🌪️", cd: 2.8, mana: 20, aim: "line", aimLength: 194, aimWidth: 64,
           desc: "刺擊疊加旋風（上限 2 層）；滿層下次 Q 突進並擊飛路徑敵人 0.6 秒。" },
      w: { name: "靈魂之斬", icon: "🌙", cd: 8.0, mana: 35, aim: "fan", aimRadius: 175,
           desc: "扇形斬擊造成物理與 4%~6% 最大生命法傷，命中獲得 2 秒護盾。" },
      e: { name: "靈魂解放", icon: "👻", cd: 11.5, mana: 45, aim: "dash",
           desc: "留錨點進入靈體狀態（移速 +22%），回歸時引爆 25%~30% 記錄真實傷害。" },
      r: { name: "命運封殺", icon: "⚡", cd: 44, mana: 90, aim: "rect", aimLength: 420, aimWidth: 104,
           desc: "0.40 秒預警後貫穿突進造成混合傷害，拉近並擊飛暈眩敵人 0.7 秒。" }
    }
  },
  kong: {
    // 任務十：戰士/坦克——Q 長按蓄力霸體強化普攻、W 翻滾、E 槌擊暈眩、R 發射器空降支援
    // 任務十一手感調整：普攻 84->68、W 位移 135->108、E 半徑 150->112 暈眩 0.85s、R 全場 2600
    // 任務十二：Q 蓄力可慢移（移速 30%）滿蓄 3.20x（使用者調整）、E 改自身中心半徑 108 暈眩 0.95s
    // 任務十三：Q 滿蓄爆發 3.70x（任務三十五）＋滿蓄附傷/暈眩/擊退（打建築夾 2.0x）、E 矩形錘擊
    // 任務二十四：E 矩形 205x116 -> 136x112（長縮短 1/3、寬幾乎不變），傷害/暈眩/前搖不變
    id: "kong", role: "戰士/坦克", buildRole: "tank", threatTags: ["tank"], blueName: "蒼藍森喜鋼", redName: "緋紅森喜鋼", icon: "🦍", faceDir: 1,
    hp: 4230, hpGrowth: 396, mp: 450, mpGrowth: 51, ad: 222, adGrowth: 28, ap: 0, apGrowth: 0,
    atkSpd: 0.90, speed: 206, range: 68, armor: 0.15, armorGrowth: 0.007, mr: 0.11, mrGrowth: 0.006, dashDist: 108, basicType: "phys",
    passive: { name: "鋼鐵蠻力", icon: "🦍", desc: "每損失 10% 生命獲得 2% 物理減傷（上限 16%）。" },
    skills: {
      q: { name: "重拳蓄力", icon: "✊", cd: 6.0, mana: 35, aim: "self", aimRadius: 140,
           desc: "長按慢移蓄力（霸體減傷）強化下次普攻，滿蓄額外重擊並暈眩 1.05 秒。" },
      w: { name: "翻滾衝撞", icon: "🤸", cd: 7.5, mana: 32, aim: "dash",
           desc: "向前翻滾短距離，對路徑與終點附近敵人造成少量物理傷害。" },
      e: { name: "轟天槌擊", icon: "🔨", cd: 9.0, mana: 45, aim: "rect", aimLength: 136, aimWidth: 112,
           desc: "蓄力 0.35 秒後重槌前方矩形範圍，造成傷害並暈眩 0.95 秒。" },
      r: { name: "發射器空降", icon: "🚀", cd: 55, mana: 95, aim: "area", aimRadius: 170, castRange: 3400,
           desc: "吟唱 1.15 秒後超遠距空降落地，造成範圍傷害並緩速 35%。" }
    }
  },
  peach: {
    // 任務二十六第七英雄：輔助/軟輔（粉紅 #f472b6／金邊 #fde047）；
    // 任務二十七被動改純輔助皇室庇護、Q 穿透小兵減半、W 沿施放方向擊退 100、
    // R 桃子強化；E 群盾＋中毒反傷。任務七十：普攻統一改為物理傷害（吃物攻 AD）
    id: "peach", role: "輔助", buildRole: "support", threatTags: ["ap", "healer"], blueName: "蒼藍碧姬公主", redName: "緋紅碧姬公主", icon: "👑",
    hp: 3420, hpGrowth: 336, mp: 510, mpGrowth: 48, ad: 126, adGrowth: 10, ap: 198, apGrowth: 26,
    atkSpd: 0.88, speed: 204, range: 220, armor: 0.10, armorGrowth: 0.005, mr: 0.10, mrGrowth: 0.005, dashDist: 165, basicType: "phys",
    passive: { name: "皇室庇護", icon: "👑", desc: "技能施加控制或治療/護盾友方時，為自身與最低血友方套 114 + 0.28 AP 護盾並回 12 魔（冷卻 4.5 秒）。" },
    skills: {
      q: { name: "白蘿蔔", icon: "🤍", cd: 4.5, mana: 35, aim: "line", aimLength: 420,
           desc: "投出蘿蔔穿透小兵；命中敵方英雄爆開造成 156 + 0.48 AP 法傷與緩速 30%，友方英雄則獲治療與加速。" },
      w: { name: "碧姬撞撞", icon: "💗", cd: 8.5, mana: 50, aim: "line", aimLength: 165, aimRadius: 90,
           desc: "衝刺撞敵造成 192 + 0.56 AP 魔法傷害，擊退 100 並暈眩 0.65 秒。" },
      e: { name: "奇諾比奧防禦", icon: "🍄", cd: 11.0, mana: 60, aim: "self", aimRadius: 190,
           desc: "為周圍友方賦予 240 + 0.52 AP 護盾（3 秒），受擊時反使攻擊者中毒 2 秒。" },
      r: { name: "碧姬綻放", icon: "🍑", cd: 55.0, mana: 100, aim: "self", aimRadius: 260,
           desc: "吟唱 1 秒後範圍法傷並睡眠 2 秒，生成 3 顆大桃子供友方回復 465 + 0.85 AP 生命。" }
    }
  },
  samus: {
    // 任務二十八第八英雄：法師/遠程砲台拉打（橘金 #f97316／能量青 #38bdf8）；
    // Q 按住蓄能（獨立於森喜鋼蓄力）、W 翻滾留彈、E 追蹤導彈、R 可轉向雷射。
    // 任務二十九：Q 蓄滿待機放開才射、E 側弧二段加速強追蹤、R 440x80、全技能傷害上調。
    // 任務七十：普攻統一改為物理傷害（吃物攻 AD）
    id: "samus", role: "法師", buildRole: "mage", threatTags: ["ap", "ap_dps"], blueName: "蒼藍薩姆斯", redName: "緋紅薩姆斯", icon: "🔫",
    hp: 3330, hpGrowth: 336, mp: 480, mpGrowth: 45, ad: 156, adGrowth: 11, ap: 228, apGrowth: 32,
    atkSpd: 0.92, speed: 206, range: 230, armor: 0.08, armorGrowth: 0.005, mr: 0.08, mrGrowth: 0.005, dashDist: 175, basicType: "phys",
    passive: { name: "能量過載", icon: "🔫", desc: "技能命中敵方英雄獲得強化普攻（冷卻 3.5 秒），額外造成 60 + 0.25 AP 法傷並減 Q 冷卻 0.8 秒。" },
    skills: {
      q: { name: "蓄能射擊", icon: "🔵", cd: 5.6, mana: 35, aim: "line", aimLength: 440,
           desc: "按住蓄能 0.90 秒可移動待機，放開發射能量球（滿蓄 550 + 0.94 AP 法傷並微緩速）。" },
      w: { name: "變形球炸彈", icon: "💣", cd: 9.0, mana: 45, aim: "line", aimLength: 175, aimRadius: 95,
           desc: "翻滾 175 並在起點留下炸彈，0.35 秒後造成 240 + 0.46 AP 法傷並緩速 25%（1.2 秒）。" },
      e: { name: "追蹤導彈", icon: "🚀", cd: 6.8, mana: 50, aim: "line", aimLength: 400,
           desc: "發射側弧加速追蹤導彈，命中爆開造成 250 + 0.44 AP 魔法傷害。" },
      r: { name: "零式雷射光線", icon: "⚡", cd: 48.0, mana: 100, aim: "line", aimLength: 440,
           desc: "獲盾並於霸體狀態發射 2.0 秒穿透雷射（共 10 跳，拖曳轉向上限 1.45 rad/s）。" }
    }
  },
  fox: {
    // 任務三十二第九英雄：射手（烈焰橘 #fb923c／星際青 #38bdf8）；
    // Q 三連普攻、W 幻影突進、E 反射罩、R 五段三輪推進轟炸（任務三十五，移除戰機），普攻為物理雷射
    id: "fox", role: "射手", buildRole: "marksman", threatTags: ["crit"], blueName: "蒼藍火狐", redName: "緋紅火狐", icon: "🦊",
    hp: 3240, hpGrowth: 312, mp: 390, mpGrowth: 36, ad: 177, adGrowth: 24, ap: 0, apGrowth: 0,
    atkSpd: 1.08, speed: 213, range: 220, armor: 0.06, armorGrowth: 0.005, mr: 0.06, mrGrowth: 0.005, dashDist: 185, basicType: "phys",
    passive: { name: "光速連攜", icon: "🦊", desc: "施放技能後 3 秒內下次普攻使 Q/W/E 冷卻各 -0.5 秒並攻速 +30%（冷卻 2 秒）。" },
    skills: {
      q: { name: "雷射三連", icon: "⚡", cd: 4.5, mana: 25, aim: "self", aimRadius: 220,
           desc: "下次普攻連射 3 發雷射（每發 37%~43% 普攻傷害），期間暴擊率 +12%~+28%（打塔 0.65 倍）。" },
      w: { name: "火狐幻影", icon: "💨", cd: 8.0, mana: 35, aim: "line", aimLength: 185,
           desc: "高速幻影突進 185，對路徑敵人造成 120 + 0.44 AD 物理傷害。" },
      e: { name: "反射罩", icon: "🛡️", cd: 10.5, mana: 40, aim: "self", aimRadius: 90,
           desc: "獲得 180 + 0.58 AD 護盾（2.5 秒），移速 +25%、攻速 +24% 並反傷 6%~10% 魔法傷害。" },
      r: { name: "阿爾溫號五段三輪轟炸", icon: "💥", cd: 50.0, mana: 100, aim: "line", aimLength: 460, aimWidth: 120,
           desc: "朝長條區域推進轟炸三輪共 15 段，造成物理傷害並刷新緩速 30%（期間可自由行動）。" }
    }
  },
  sheik: {
    // 任務三十三第十英雄：刺客/打野（暗影紫 #a855f7／翠青 #2dd4bf）；
    // Q 飛針疊印、W 瞬身踢引爆、E 煙霧隱匿、R 影舞瞬殺，普攻近戰影刃（range 115）
    id: "sheik", role: "刺客", buildRole: "assassin", threatTags: [], blueName: "蒼藍希克", redName: "緋紅希克", icon: "🥷",
    hp: 3218, hpGrowth: 324, mp: 420, mpGrowth: 39, ad: 180, adGrowth: 23, ap: 60, apGrowth: 9, //v1.2 任務 6 數值放大
    atkSpd: 1.12, speed: 218, range: 115, armor: 0.08, armorGrowth: 0.006, mr: 0.07, mrGrowth: 0.006, dashDist: 255, basicType: "phys",   // 任務三十五希克切入：W 235->255
    passive: { name: "影針印記", icon: "🥷", desc: "Q 疊加印記（上限 6 層，單層 48 + 0.14 AD 法傷）。普攻單消 1 層；W 全引爆 1.15×；R 末斬全引爆 1.22×（滿層 +1 層）。" },
    skills: {
      q: { name: "飛針連射", icon: "🪡", cd: 2.6, mana: 25, aim: "line", aimLength: 340,
           desc: "連射 3 枚穿透小兵的飛針，每針造成 60 + 0.16 AD 物理傷害並疊加影針印記。" },
      w: { name: "瞬身踢", icon: "🦶", cd: 7.5, mana: 40, aim: "line", aimLength: 255,
           desc: "突進 255 造成 168 + 0.46 AD 物理傷害，並以 1.15× 引爆全部剩餘印記。" },
      e: { name: "炸裂丸", icon: "💣", cd: 9.5, mana: 45, aim: "area", aimRadius: 115, castRange: 360,
           desc: "投擲炸彈造成 210 + 0.55 AD 物理傷害，緩速 22% 並減物防 18%（3 秒）。" },
      r: { name: "影舞瞬殺", icon: "⚔️", cd: 48.0, mana: 95, aim: "line", aimLength: 290,
           desc: "突刺 290 發動 3 次斬擊（共 648 + 1.38 AD），末斬以 1.22× 全引爆印記（滿層 +1 層）。" }
    }
  }
};
function skillDef(h, key) { return ARCHETYPES[h.archetype].skills[key]; }
var AI_SKILL_ORDER = {
  ranged: ["r", "q", "w", "e"], melee: ["r", "q", "e", "w"],
  mage: ["r", "q", "w", "e"], tank: ["r", "q", "w", "e"],
  assassin: ["r", "q", "e", "w"], kong: ["r", "q", "e", "w"],
  peach: ["r", "q", "w", "e"],   // 任務二十六碧姬 AI 點技順序
  samus: ["r", "q", "e", "w"],   // 任務二十八薩姆斯 AI 點技順序
  fox: ["r", "q", "e", "w"],   // 任務三十二火狐 AI 點技順序
  sheik: ["r", "q", "w", "e"]   // 任務三十三希克 AI 點技順序
};
function isMeleeLike(h) { return h.archetype === "melee" || h.archetype === "tank" || h.archetype === "assassin" || h.archetype === "kong" || h.archetype === "sheik"; }   // 任務三十三希克近戰影刃（range 115）
function isRangedLike(h) { return h.archetype === "ranged" || h.archetype === "mage" || h.archetype === "peach" || h.archetype === "samus" || h.archetype === "fox"; }

/* Gemini 任務三再改版：技能小字標籤查詢表（獨立於 ARCHETYPES，
   只在 updateSkillButtons 初始化/切換英雄時寫入一次，不進 updateHUD） */
var SKILL_TAGS = {
  ranged: { q: "強化", w: "破甲", e: "位移", r: "爆發" },   // 任務九普攻核心
  melee:  { q: "傷害", w: "護盾", e: "位移", r: "爆發" },
  mage:   { q: "法陣", w: "眩暈", e: "反噬", r: "轟炸" },   // 任務六十八莉安格重做
  tank:   { q: "飛爪", w: "加速", e: "擊飛", r: "漩渦" },   // 任務六十七布里克重做
  assassin: { q: "旋風", w: "護盾", e: "靈體", r: "封殺" },   // 任務六十六影刃犽凝重做
  kong: { q: "蓄力", w: "位移", e: "暈眩", r: "支援" },
  peach: { q: "治療", w: "控制", e: "護盾", r: "控制" },   // 任務二十六碧姬公主
  samus: { q: "蓄能", w: "位移", e: "追蹤", r: "雷射" },   // 任務二十八薩姆斯
  fox: { q: "三連", w: "幻影", e: "護盾", r: "轟炸" },   // 任務三十二火狐；任務三十五 R 五段三輪轟炸
  sheik: { q: "疊印", w: "引爆", e: "破防", r: "斬殺" }   // 任務三十三希克；任務六十五 E 改炸裂丸
};
