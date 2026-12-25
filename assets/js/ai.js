"use strict";
/* assets/js/ai.js — 任務二十三純搬家拆分（原 index.html 單檔逐字搬移，零數值/邏輯修改）
   職責：getEnemyTowerThreat/aiBuy/aiSpendSkillPoints/updateAI/updateMinion（純宣告） */
function aiRand() {
  return (typeof nextRand === "function" && typeof G !== "undefined" && G) ? nextRand() : Math.random();
}
function aiSpendSkillPoints(h) {
  if (!h || !h.skillRanks) return;
  var order = AI_SKILL_ORDER[h.archetype] || AI_SKILL_ORDER.ranged;
  var guard = 0;
  while ((h.skillPoints || 0) > 0 && guard++ < 24) {
    var spent = false;
    for (var i = 0; i < order.length; i++) {
      if (canLevelSkill(h, order[i])) { levelUpSkill(h, order[i]); spent = true; break; }
    }
    if (!spent) break;   // 點數留待升級（門檻未到）不硬點
  }
}
// v1.2 任務 5：巨龍之力光環同步（持有者範圍內己方小兵 maxHp/ad ×1.5，不疊加，進出維持血量百分比且 >=1 HP）
function syncMinionEpicAura(m) {
  if (!m || !m.alive || !G || !G.heroes) return;
  if (typeof m.baseMaxHp !== "number" || m.baseMaxHp <= 0) m.baseMaxHp = m.maxHp;
  if (typeof m.baseAd !== "number" || m.baseAd <= 0) m.baseAd = m.ad;
  var auraR = (typeof EPIC_CONFIG !== "undefined" && EPIC_CONFIG.minionAuraRange) ? EPIC_CONFIG.minionAuraRange : 400;
  var hpMul = (typeof EPIC_CONFIG !== "undefined" && EPIC_CONFIG.minionHpMul) ? EPIC_CONFIG.minionHpMul : 1.5;
  var adMul = (typeof EPIC_CONFIG !== "undefined" && EPIC_CONFIG.minionAdMul) ? EPIC_CONFIG.minionAdMul : 1.5;
  var shouldBuff = false;
  for (var i = 0; i < G.heroes.length; i++) {
    var hh = G.heroes[i];
    if (hh && hh.alive && hh.team === m.team && G.time < (hh.epicBuffUntil || 0) && dist(m, hh) <= auraR) {
      shouldBuff = true;
      break;
    }
  }
  if (shouldBuff === !!m.epicBuffed) return;
  var ratio = m.maxHp > 0 ? clamp(m.hp / m.maxHp, 0, 1) : 1;
  m.epicBuffed = shouldBuff;
  m.maxHp = shouldBuff ? m.baseMaxHp * hpMul : m.baseMaxHp;
  m.ad = shouldBuff ? m.baseAd * adMul : m.baseAd;
  m.hp = clamp(Math.max(1, m.maxHp * ratio), 1, m.maxHp);
}
function updateMinion(m, dt) {
  if (!m.alive) return;
  syncMinionEpicAura(m);
  m.atkCd -= dt; m.flash = Math.max(0, m.flash - dt);
  updatePoison(m);   // 任務二十六：中毒結算
  updateRedBurn(m);  // 任務五十三：紅 Buff 真傷灼燒結算
  updateDemonBurn(m); // v1.2 任務 7：惡魔的微笑灼燒結算
  if (!m.alive) return;
  if (isStunned(m) || isSleeping(m)) { m.moving = false; return; }
  var pushSign = teamPushSign(m.team);   // 任務十四：沿 s 軸推向敵方
  var target = null;

  if (m.aggroTarget && m.aggroTarget.alive && !isKongFlying(m.aggroTarget) && !sheikIsStealthed(m.aggroTarget) &&
      (typeof canTeamSee !== "function" || canTeamSee(m.team, m.aggroTarget)) &&
      G.time < m.aggroUntil && dist(m, m.aggroTarget) < 420)   // 任務三十四 / v1.1-c：進草或隱匿斷小兵仇恨
    target = m.aggroTarget;
  else {
    m.aggroTarget = null;
    // v1.1-g：進塔範圍或貼近敵方建築時優先拆塔；否則先打小兵再打近身英雄
    var foeStruct = frontStructure(enemyOf(m.team));
    if (foeStruct && foeStruct.alive && !structureInvulnerable(foeStruct) &&
        dist(m, foeStruct) <= structureRange(foeStruct) + 35) {
      target = foeStruct;
    } else {
      target = nearestEnemyUnit(m, 265, false);
      if (!target) {
        var foeHero = G.heroes.filter(function (h) {
          return h.alive && h.team !== m.team && !isKongFlying(h) && !sheikIsStealthed(h) &&
            (typeof canTeamSee !== "function" || canTeamSee(m.team, h));
        })[0];
        if (foeHero && dist(m, foeHero) < 190) target = foeHero;
      }
      if (!target) target = foeStruct;
    }
  }
  if (!target) {
    // 任務十四：無鎖定目標沿兵線主軸前進——前瞻 140px、法線偏移收斂至 laneOff
    var lc = toLaneCoord(m.x, m.y);
    var nextS = clamp(lc.s + pushSign * 140, 0, LANE.len);
    var ahead = lanePoint(nextS, m.laneOff);
    moveToward(m, ahead.x, ahead.y, dt,
      m.speed * (G.time < (m.slowUntil || 0) ? 1 - m.slowFactor : 1) *
        (G.time < (m.speedBuffUntil || 0) ? 1 + (m.speedBuffFactor || 0) : 1));
    return;
  }

  var d = dist(m, target);
  var reach = m.range + target.r;
  if (d <= reach) {
    m.moving = false;
    m.facing = Math.atan2(target.y - m.y, target.x - m.x);
    if (m.atkCd <= 0) {
      // 任務三十六護衛軍降攻速/聖騎光環：攻速降低換算為攻擊間隔拉長
      m.atkCd = (m.type === "caster" ? 1.25 : 1.1) *
        (G.time < (m.atkSpdDownUntil || 0) ? 1 / 0.80 : 1) *
        ((target.kind === "hero" && hasItem(target, "paladin_shield") &&
          dist(m, target) <= 180) ? 1 / 0.84 : 1);
      var rampMin = Math.max(0, (G.time - MINION_RAMP_START) / 60);
      var structMul = 1 + rampMin * MINION_RAMP_STRUCT_PER_MIN;   // v1.2 任務 6：移除對建築增傷上限
      if (m.type === "caster") {
        var cDmg = m.ad * ((target.kind === "tower" || target.kind === "nexus") ? structMul : 1);
        G.projectiles.push({ kind: "caster", team: m.team, source: m, target: target,
          x: m.x, y: m.y - 14, speed: 430, dmg: cDmg, radius: 6, life: 2.5,
          color: TEAM[m.team].main, dmgType: "magic" });
      } else {
        var dmg = m.ad;
        if (target.kind === "tower" || target.kind === "nexus")
          dmg *= (m.type === "siege" ? 2.1 : 0.85) * structMul;
        damage(target, dmg, m, { basic: true });   // 任務三十六近戰小兵普攻旗標（護衛軍/物防鞋判定）
        addParticles(target.x, target.y, 3, "#e2e8f0", 90, 0.3, 3);
      }
    }
  } else {
    // 任務十四：朝目標移動改 (s,d) 運算——目標點沿 s 軸退 target.r*0.4（貼建築邊緣），
    // 打建築時法線偏移收斂至 laneOff*0.7（保持在兵線附近，0° 與改版前完全一致），
    // 打小兵/英雄時 d 對齊目標 d
    var tc = toLaneCoord(target.x, target.y);
    var aimD = (target.kind === "minion" || target.kind === "hero") ? tc.d : m.laneOff * 0.7;
    var aim = lanePoint(tc.s - pushSign * (target.r * 0.4), aimD);
    moveToward(m, aim.x, aim.y, dt,
      m.speed * (G.time < (m.slowUntil || 0) ? 1 - m.slowFactor : 1) *
        (G.time < (m.speedBuffUntil || 0) ? 1 + (m.speedBuffFactor || 0) : 1));
  }
}

/* ---------- AI 英雄 ---------- */
function aiBuy(h, force) {
  if (G.time < 18 && !force) return;   // 開局先讓玩家有時間買第一件散件（訓練 +14000 force 立即買）
  // 任務十九：AI 依 REC_ORDER 目標大裝走散件合成（recommendedItems 已判定：
  // 買得起大裝先合成、否則買得起的散件；第 6 大裝時 5 大+1 空先買散件
  // 填滿、存夠差價後滿格合成，不跳買大裝、不卡格）
  var guard = 0;
  while (guard++ < 8) {
    var recs = recommendedItems(h);
    if (!recs.length) break;
    var item = recs[0];
    if (item.tier === 2 && h.items.length < MAX_ITEMS &&
        getItemPurchaseInfo(h, item).consumeIdx.length === 0)
      item = itemById(item.recipe[0]);   // 先買散件再合成，不跳買大裝
    if (!purchaseItem(h, item)) break;
    if (item.tier === 2) feed("敵方英雄合成了" + item.icon + item.name);
  }
}
/* Gemini 任務六建立、任務七收窄、任務九統一坦塔半徑、任務十二主堡納入攻防：
   掃描存活敵方建築（tower/nexus），射程依建築（塔 310 / 主堡 295）+ 緩衝 pad 14；
   hasMinionTank 為建築中心射程+30（塔 340 / 主堡 325）內有存活己方小兵，
   與無兵減傷 100% 恢復半徑一致。優先回傳鎖定 h 者，其次最近的塔/主堡威脅；
   規則 A/B 對塔與主堡皆適用（有兵坦住正常拆、無兵/被鎖定撤出等兵線）。 */
function getEnemyTowerThreat(h) {
  var pad = 14;   // 任務七：38 -> 14
  var targeting = null, nearestTower = null, nearestNexus = null;
  G.structures.forEach(function (st) {
    if (!st.alive || st.team === h.team) return;
    var d = dist(h, st);
    // aggroHero 需同時檢查 aggroUntil，過期仇恨不算鎖定（updateTower 每幀亦會清除）
    var isTargetingMe = st.currentTarget === h ||
      (st.aggroHero === h && G.time < st.aggroUntil);
    var rng = structureRange(st);
    var inRange = d < rng + pad;
    if (!isTargetingMe && !inRange) return;
    var hasMinionTank = false;
    for (var i = 0; i < G.minions.length; i++) {
      var m = G.minions[i];
      if (m.alive && m.team === h.team && dist(m, st) <= rng + 30) {   // 塔 340 / 主堡 325，與減傷半徑一致
        hasMinionTank = true; break;
      }
    }
    var info = { tower: st, dist: d, range: rng, isTargetingMe: isTargetingMe,
                 inRange: inRange, hasMinionTank: hasMinionTank };
    if (isTargetingMe) {
      if (!targeting || d < targeting.dist) targeting = info;
    } else if (st.kind === "tower") {
      if (!nearestTower || d < nearestTower.dist) nearestTower = info;
    } else if (!nearestNexus || d < nearestNexus.dist) {
      nearestNexus = info;
    }
  });
  return targeting || nearestTower || nearestNexus;
}
function isTankOrSupport(h) {
  return !!(h && (h.archetype === "tank" || h.archetype === "peach"));
}
function isEnemyVisibleToTeam(team, o) {
  if (!o || !o.alive) return false;
  if (typeof isKongFlying === "function" && isKongFlying(o)) return false;
  if (typeof sheikIsStealthed === "function" && sheikIsStealthed(o)) return false;
  if (typeof canTeamSee === "function" && !canTeamSee(team, o)) return false;
  return true;
}
function getVisibleEnemiesNear(team, x, y, radius) {
  var list = [];
  if (!G || !G.heroes) return list;
  for (var i = 0; i < G.heroes.length; i++) {
    var o = G.heroes[i];
    if (o.team === team || !isEnemyVisibleToTeam(team, o)) continue;
    if (distXY(x, y, o.x, o.y) <= radius) list.push(o);
  }
  return list;
}
// v1.2 任務 5 微調：判斷目標是否位於「無己方小兵坦傷」的敵方防禦塔／主堡內（暫時不可靠近接戰）
function isUnitUnderEmptyEnemyTower(team, u) {
  if (!u || !G || !G.structures) return false;
  for (var i = 0; i < G.structures.length; i++) {
    var st = G.structures[i];
    if (!st || !st.alive || st.team === team) continue;
    var rng = structureRange(st);
    if (distXY(u.x, u.y, st.x, st.y) > rng + 20) continue;
    var hasTank = (G.minions || []).some(function (m) {
      return m.alive && m.team === team && dist(m, st) <= rng + 30;
    });
    if (!hasTank) return true;
  }
  return false;
}
// v1.2 任務 5：交戰範圍內優先鎖定「當前血量絕對值最低」的可見敵方英雄（排除敵方泉水禁區與優先避開空塔內龜縮敵人）
function pickAiEnemyHero(h, engageCap) {
  var enemyTeam = enemyOf(h.team);
  var enemyFountain = FOUNTAIN_POS[enemyTeam];
  var rangeNow = heroStats(h).range;
  var cap = engageCap || Math.max(rangeNow + 260, 500);
  var bestSafeLow = null, bestSafeLowHp = 1e12, bestSafeLowD = 1e9;
  var bestLow = null, bestLowHp = 1e12, bestLowD = 1e9;
  var bestVis = null, bestVisD = 1e9;
  var bestAny = null, bestAnyD = 1e9;
  var fallback = null;
  for (var i = 0; i < G.heroes.length; i++) {
    var o = G.heroes[i];
    if (o.team === h.team) continue;
    if (!fallback) fallback = o;
    if (!o.alive) continue;
    var d = dist(h, o);
    if (d < bestAnyD) { bestAnyD = d; bestAny = o; }
    if (!isEnemyVisibleToTeam(h.team, o)) continue;
    if (d < bestVisD) { bestVisD = d; bestVis = o; }
    if (d > cap) continue;
    if (enemyFountain && distXY(o.x, o.y, enemyFountain.x, enemyFountain.y) < FOUNTAIN_BAN_R) continue;
    if (!isUnitUnderEmptyEnemyTower(h.team, o)) {
      if (o.hp < bestSafeLowHp - 1 || (Math.abs(o.hp - bestSafeLowHp) <= 1 && d < bestSafeLowD)) {
        bestSafeLowHp = o.hp; bestSafeLowD = d; bestSafeLow = o;
      }
    }
    if (o.hp < bestLowHp - 1 || (Math.abs(o.hp - bestLowHp) <= 1 && d < bestLowD)) {
      bestLowHp = o.hp; bestLowD = d; bestLow = o;
    }
  }
  return bestSafeLow || bestLow || bestVis || bestAny || fallback || h;
}
// v1.2 任務 5：動態估算目前參與打龍的己方總 DPS（供 1 秒斬殺收尾判斷）
function estimateDragonTeamDps(team, epicMon) {
  if (!G || !G.heroes || !epicMon) return 0;
  var totalDps = 0;
  for (var i = 0; i < G.heroes.length; i++) {
    var ah = G.heroes[i];
    if (!ah || !ah.alive || ah.team !== team) continue;
    var nearDragon = dist(ah, epicMon) <= 620 || (ah.ai && ah.ai.state === "jungle" && ah.ai.jungleTarget === epicMon);
    if (!nearDragon) continue;
    var st = heroStats(ah);
    var aaDps = st.ad * (1 + (st.crit || 0) * ((st.critDmg || 1.55) - 1)) * (st.atkSpd || 1);
    var skillDps = (st.ap * 0.45 + st.ad * 0.30) * (1 + (st.cdr || 0));
    var epicMul = (G.time < (ah.epicBuffUntil || 0)) ? 1.20 : 1;
    totalDps += (aaDps + skillDps) * epicMul * 0.90;
  }
  return totalDps;
}
// v1.2 任務 5：3v3 輕量級隊伍決策狀態（僅供電腦 AI 參考，絕不干擾真人玩家）
function getTeamPlan(team) {
  if (!G) return { mode: "push", claimedCamps: {} };
  if (!G.aiTeamPlan) G.aiTeamPlan = { blue: null, red: null };
  var prev = G.aiTeamPlan[team];
  if (prev && G.time < prev.expiresAt) return prev;
  var enemyTeam = enemyOf(team);
  var pushSign = teamPushSign(team);
  var allies = [], enemiesAlive = [], enemyTotal = 0;
  for (var i = 0; i < G.heroes.length; i++) {
    var hh = G.heroes[i];
    if (!hh) continue;
    if (hh.team === team) {
      if (hh.alive) allies.push(hh);
    } else {
      enemyTotal++;
      if (hh.alive) enemiesAlive.push(hh);
    }
  }
  var claimedCamps = {};
  for (var ci = 0; ci < allies.length; ci++) {
    var ahc = allies[ci];
    if (!ahc.isPlayer && ahc.ai && ahc.ai.state === "jungle" && ahc.ai.jungleTarget && ahc.ai.jungleTarget.id) {
      claimedCamps[ahc.ai.jungleTarget.id] = ahc.heroId;
    }
  }
  var plan = {
    mode: "push",
    dragonFocus: null,
    focusTarget: null,
    focusX: 0,
    focusY: 0,
    canFinishDragonIn1s: false,
    claimedCamps: claimedCamps,
    expiresAt: G.time + 0.25
  };
  var myTower = frontStructure(team);
  var myTowerThreatened = !!(myTower && (G.minions || []).some(function (m) {
    return m.alive && m.team === enemyTeam && dist(m, myTower) < 520;
  }));
  var enemyHalfDead = enemyTotal > 0 && (enemyTotal - enemiesAlive.length) > enemyTotal * 0.5;
  var lanePushedPastMid = false;
  for (var mi = 0; mi < (G.minions || []).length; mi++) {
    var mn = G.minions[mi];
    if (mn.alive && mn.team === team) {
      if ((toLaneCoord(mn.x, mn.y).s - LANE.midS) * pushSign > 0) {
        lanePushedPastMid = true;
        break;
      }
    }
  }
  var epicMon = G.epicMonster;
  if (epicMon && epicMon.alive && allies.length > 0) {
    var allyNearDragon = allies.filter(function (a) {
      return dist(a, epicMon) <= 620 || (a.ai && a.ai.state === "jungle" && a.ai.jungleTarget === epicMon);
    });
    var alreadyStarted = !!(
      (prev && prev.mode === "dragon") ||
      (epicMon.aggro && epicMon.aggro.team === team) ||
      (epicMon.hp < epicMon.maxHp * 0.99 && allies.some(function (a) { return dist(a, epicMon) <= 360; }))
    );
    var healthyAllies = allies.filter(function (a) { return a.hp / Math.max(1, a.maxHp) >= 0.55 && a.level >= 4; });
    var canStartDragon = (lanePushedPastMid || enemyHalfDead) && !myTowerThreatened &&
      healthyAllies.length >= (allies.length >= 2 ? (enemyHalfDead ? 1 : 2) : 1);
    if (alreadyStarted || canStartDragon) {
      var finishSec = (typeof AI_DRAGON_FINISH_SEC === "number") ? AI_DRAGON_FINISH_SEC : 1.0;
      var dps = estimateDragonTeamDps(team, epicMon);
      var canFinishIn1s = dps * finishSec >= epicMon.hp;
      plan.canFinishDragonIn1s = canFinishIn1s;
      var intruders = getVisibleEnemiesNear(team, epicMon.x, epicMon.y, 520);
      var fighters = allyNearDragon.length > 0 ? allyNearDragon : healthyAllies;
      var avgAllyHp = fighters.length > 0
        ? fighters.reduce(function (acc, a) { return acc + a.hp / Math.max(1, a.maxHp); }, 0) / fighters.length
        : 0;
      if (intruders.length === 0) {
        if (!alreadyStarted || avgAllyHp >= 0.36 || canFinishIn1s) {
          plan.mode = "dragon";
          plan.dragonFocus = "finish";
          plan.focusX = epicMon.x;
          plan.focusY = epicMon.y;
        }
      } else if (canFinishIn1s && (avgAllyHp > 0.24 || fighters.some(function (a) { return a.hp / Math.max(1, a.maxHp) > 0.30; }))) {
        plan.mode = "dragon";
        plan.dragonFocus = "finish";
        plan.focusX = epicMon.x;
        plan.focusY = epicMon.y;
      } else {
        var avgEnemyHp = intruders.reduce(function (acc, e) { return acc + e.hp / Math.max(1, e.maxHp); }, 0) / intruders.length;
        if (avgAllyHp >= 0.45 && (fighters.length >= intruders.length || avgAllyHp >= avgEnemyHp - 0.08)) {
          plan.mode = "dragon";
          plan.dragonFocus = "fight";
          var lowIntr = intruders[0];
          for (var ii = 1; ii < intruders.length; ii++) {
            if (intruders[ii].hp < lowIntr.hp) lowIntr = intruders[ii];
          }
          plan.focusTarget = lowIntr;
          plan.focusX = lowIntr.x;
          plan.focusY = lowIntr.y;
        } else if (epicMon.hp / Math.max(1, epicMon.maxHp) <= 0.30 && avgAllyHp >= 0.35) {
          plan.mode = "dragon";
          plan.dragonFocus = "finish";
          plan.focusX = epicMon.x;
          plan.focusY = epicMon.y;
        }
      }
    }
  }
  // v1.2 任務 5 微調：前往吃龍途中（尚未於龍坑開打且非 1 秒斬殺），若同行隊友半路遭敵攔截則轉為團隊支援接戰
  if (plan.mode === "dragon" && !plan.canFinishDragonIn1s && epicMon && epicMon.alive &&
      (epicMon.hp >= epicMon.maxHp * 0.95 || !allies.some(function (a) { return dist(a, epicMon) <= 320; }))) {
    for (var rci = 0; rci < allies.length; rci++) {
      var ral = allies[rci];
      if (dist(ral, epicMon) <= 300) continue;
      var ralHit = (G.time - (ral.lastHeroDamagedAt || -99)) < 1.8;
      var ralFoes = getVisibleEnemiesNear(team, ral.x, ral.y, ralHit ? 620 : 420).filter(function (e) {
        return !isUnitUnderEmptyEnemyTower(team, e);
      });
      if (ralFoes.length > 0) {
        var rBest = ralFoes[0];
        for (var rfi = 1; rfi < ralFoes.length; rfi++) {
          if (ralFoes[rfi].hp < rBest.hp) rBest = ralFoes[rfi];
        }
        plan.mode = "teamfight";
        plan.dragonFocus = null;
        plan.focusTarget = rBest;
        plan.focusX = ral.x;
        plan.focusY = ral.y;
        break;
      }
    }
  }
  if (plan.mode === "push") {
    var fightAnchor = null;
    for (var fi = 0; fi < allies.length; fi++) {
      var al = allies[fi];
      var recentCombat = (G.time - (al.lastHeroDamagedAt || -99)) < 2.2;
      var foesClose = getVisibleEnemiesNear(team, al.x, al.y, 440).filter(function (e) {
        return recentCombat || !isUnitUnderEmptyEnemyTower(team, e);
      });
      if (recentCombat || foesClose.length > 0) {
        var nearFoes = getVisibleEnemiesNear(team, al.x, al.y, 620).filter(function (e) {
          return recentCombat || !isUnitUnderEmptyEnemyTower(team, e);
        });
        if (nearFoes.length > 0) {
          fightAnchor = al;
          var bestFocus = nearFoes[0];
          for (var nfi = 1; nfi < nearFoes.length; nfi++) {
            if (nearFoes[nfi].hp < bestFocus.hp) bestFocus = nearFoes[nfi];
          }
          plan.mode = "teamfight";
          plan.focusTarget = bestFocus;
          plan.focusX = fightAnchor.x;
          plan.focusY = fightAnchor.y;
          break;
        }
      }
    }
  }
  G.aiTeamPlan[team] = plan;
  return plan;
}
function findEnemyWarningThreat(h) {
  var enemyTeam = enemyOf(h.team);
  for (var i = 0; i < G.aoes.length; i++) {
    var a = G.aoes[i];
    if (a.team !== enemyTeam || a.fired) continue;
    if ((a.kind === "meteor" || a.kind === "samusBomb" || a.kind === "lianggeQ") &&
        distXY(a.x, a.y, h.x, h.y) <= (a.r || 95) + 22)
      return { x: a.x, y: a.y, r: a.r || 95, isUlt: a.kind === "meteor", isMajor: a.kind === "meteor" };
  }
  for (var j = 0; j < G.heroes.length; j++) {
    var o = G.heroes[j];
    if (!o.alive || o.team !== enemyTeam) continue;
    if (o.kongLaunch && distXY(o.kongLaunch.targetX, o.kongLaunch.targetY, h.x, h.y) <= 195)
      return { x: o.kongLaunch.targetX, y: o.kongLaunch.targetY, r: 175, isUlt: true, isMajor: true };
    if (o.kongWindup && distXY(o.kongWindup.ox, o.kongWindup.oy, h.x, h.y) <= (o.kongWindup.len || 136) + 28)
      return { x: o.kongWindup.ox, y: o.kongWindup.oy, r: 120, isUlt: false, isMajor: false };
    if (o.peachChannelR && dist(o, h) <= 275)
      return { x: o.x, y: o.y, r: 260, isUlt: true, isMajor: true };
    if (o.meleeRWindup && dist(o, h) <= (o.meleeRWindup.radius || 190) + 28)
      return { x: o.x, y: o.y, r: (o.meleeRWindup.radius || 190), isUlt: true, isMajor: true };
    if (o.brickEWindup && distXY(o.brickEWindup.x, o.brickEWindup.y, h.x, h.y) <= (o.brickEWindup.r || 90) + 24)
      return { x: o.brickEWindup.x, y: o.brickEWindup.y, r: (o.brickEWindup.r || 90) + 12, isUlt: false, isMajor: false };
    if (o.brickRChannel && dist(o, h) <= (o.brickRChannel.r || 175) + 24 &&
        Math.abs(angDiff(safeAngleTo(o, h, o.brickRChannel.angle), o.brickRChannel.angle)) <= (o.brickRChannel.halfArc || Math.PI / 6) + 0.2)
      return { x: o.x, y: o.y, r: (o.brickRChannel.r || 175), isUlt: true, isMajor: true };
    if (o.yoneRWindup) {
      var yw = o.yoneRWindup, yCos = Math.cos(yw.angle), ySin = Math.sin(yw.angle);
      var ydx = h.x - yw.ox, ydy = h.y - yw.oy;
      var yProj = ydx * yCos + ydy * ySin;
      var yPerp = Math.abs(-ydx * ySin + ydy * yCos);
      if (yProj >= -20 && yProj <= yw.len + 30 && yPerp <= yw.halfW + 45)
        return { x: yw.ox + yCos * clamp(yProj, 0, yw.len), y: yw.oy + ySin * clamp(yProj, 0, yw.len), r: yw.halfW + 50, isUlt: true, isMajor: true };
    }
    if (o.foxSquadron && o.foxSquadron.waves < 15) {
      var sq = o.foxSquadron, seg = sq.segments[sq.waves];
      var midD = (seg[0] + seg[1]) * 0.5;
      var sx = sq.ox + Math.cos(sq.angle) * midD, sy = sq.oy + Math.sin(sq.angle) * midD;
      if (distXY(sx, sy, h.x, h.y) <= sq.halfW + 65)
        return { x: sx, y: sy, r: sq.halfW + 50, isUlt: true, isMajor: true };
    }
    if (o.samusBeam) {
      var sbAng = o.samusBeam.angle || 0, sbCos = Math.cos(sbAng), sbSin = Math.sin(sbAng);
      var sbdx = h.x - o.x, sbdy = h.y - o.y;
      var sbProj = sbdx * sbCos + sbdy * sbSin;
      var sbPerp = Math.abs(-sbdx * sbSin + sbdy * sbCos);
      if (sbProj > 0 && sbProj <= 450 && sbPerp <= 58)
        return { x: o.x + sbCos * sbProj, y: o.y + sbSin * sbProj, r: 72, isUlt: true, isMajor: true };
    }
  }
  return null;
}
// v1.2 任務 5：敵方非必中技能投射物軌跡預測閃避（不含普攻／塔／小兵必中彈）
function findIncomingSkillshotThreat(h) {
  if (!G || !G.projectiles) return null;
  var enemyTeam = enemyOf(h.team);
  var best = null, bestT = 1e9;
  for (var i = 0; i < G.projectiles.length; i++) {
    var p = G.projectiles[i];
    if (!p || p.team !== enemyTeam || p.target) continue;
    if (p.kind === "basic" || p.kind === "tower" || p.kind === "caster") continue;
    var vx = p.vx, vy = p.vy;
    if (typeof vx !== "number" || typeof vy !== "number") {
      if (typeof p.angle === "number" && typeof p.speed === "number") {
        vx = Math.cos(p.angle) * p.speed;
        vy = Math.sin(p.angle) * p.speed;
      } else continue;
    }
    var spd2 = vx * vx + vy * vy;
    if (spd2 < 100) continue;
    var rx = h.x - p.x, ry = h.y - p.y;
    var tHit = (rx * vx + ry * vy) / spd2;
    if (tHit < 0.02 || tHit > 0.75) continue;
    var cx = p.x + vx * tHit, cy = p.y + vy * tHit;
    var dx = h.x - cx, dy = h.y - cy;
    var perp = Math.sqrt(dx * dx + dy * dy);
    var dangerR = (p.radius || 14) + (h.r || 20) + 18;
    if (perp > dangerR) continue;
    if (tHit < bestT) {
      bestT = tHit;
      var pAng = Math.atan2(vy, vx);
      var cross = vx * ry - vy * rx;
      var side = cross >= 0 ? 1 : -1;
      var dodgeAng = pAng + side * Math.PI * 0.5;
      var isMajorProj = (p.kind === "brickHook" || p.kind === "samusQ" || p.kind === "lianggeW" || p.kind === "samusMissile");
      best = { x: cx, y: cy, r: dangerR + 42, dodgeAngle: dodgeAng, isProjectile: true, isUlt: false, isMajor: isMajorProj };
    }
  }
  return best;
}
/* v1.2 任務 5 補強：全狀態雙向史詩野坑導航（精準幾何線段×岩壁圓判定，
   涵蓋 retreat / heal / chase / push / jungle / towerRetreat，坑內外出入皆繞經開口） */
function segmentHitsPitWall(x1, y1, x2, y2, pit, unitR) {
  if (typeof TERRAIN_WALLS === "undefined" || !TERRAIN_WALLS || !TERRAIN_WALLS.length) return false;
  var dx = x2 - x1, dy = y2 - y1;
  var len2 = dx * dx + dy * dy;
  var pad = (typeof unitR === "number" ? unitR : 24) + 6;
  for (var i = 0; i < TERRAIN_WALLS.length; i++) {
    var w = TERRAIN_WALLS[i];
    if (!w || w.pitId !== pit.id) continue;
    var t = len2 > 0.001 ? clamp(((w.x - x1) * dx + (w.y - y1) * dy) / len2, 0, 1) : 0;
    var px = x1 + dx * t, py = y1 + dy * t;
    var rr = (w.r || 30) + pad;
    var ex = w.x - px, ey = w.y - py;
    if (ex * ex + ey * ey < rr * rr) return true;
  }
  return false;
}
function getEpicPitMouthPoint(pit, extraR) {
  var r = pit.wallArcR + pit.wallThickR + (typeof extraR === "number" ? extraR : 62);
  return {
    x: clamp(pit.x + Math.cos(pit.mouthAngle) * r, 70, WORLD.w - 70),
    y: clamp(pit.y + Math.sin(pit.mouthAngle) * r, 80, WORLD.h - 80)
  };
}
function steerAroundEpicPit(h, tx, ty) {
  if (typeof EPIC_PITS === "undefined" || !EPIC_PITS || !EPIC_PITS.length) {
    return { x: tx, y: ty };
  }
  var ur = (h && h.r) ? h.r : 24;
  for (var i = 0; i < EPIC_PITS.length; i++) {
    var pit = EPIC_PITS[i];
    if (!segmentHitsPitWall(h.x, h.y, tx, ty, pit, ur)) continue;
    var heroD = distXY(h.x, h.y, pit.x, pit.y);
    var tgtD = distXY(tx, ty, pit.x, pit.y);
    var heroAng = Math.atan2(h.y - pit.y, h.x - pit.x);
    var mouthOut = getEpicPitMouthPoint(pit, 62);
    // 情況 A：AI 位於坑內或貼近內壁 → 先出坑口
    if (heroD < pit.wallArcR + 10) {
      if (segmentHitsPitWall(h.x, h.y, mouthOut.x, mouthOut.y, pit, ur)) {
        return {
          x: clamp(pit.x + Math.cos(pit.mouthAngle) * 58, 70, WORLD.w - 70),
          y: clamp(pit.y + Math.sin(pit.mouthAngle) * 58, 80, WORLD.h - 80)
        };
      }
      return mouthOut;
    }
    // 情況 B1：AI 在坑外、目標在坑內 → 從側翼繞至坑口進入
    if (tgtD < pit.wallArcR + 14) {
      var diff = angDiff(heroAng, pit.mouthAngle);
      if (Math.abs(diff) > 1.70) {
        var sideSign = diff >= 0 ? 1 : -1;
        var sideAng = pit.mouthAngle + sideSign * 1.12;
        var sideR = pit.wallArcR + pit.wallThickR + 68;
        return {
          x: clamp(pit.x + Math.cos(sideAng) * sideR, 70, WORLD.w - 70),
          y: clamp(pit.y + Math.sin(sideAng) * sideR, 80, WORLD.h - 80)
        };
      }
      return getEpicPitMouthPoint(pit, 54);
    }
    // 情況 B2：AI 與目標皆在坑外、直線切過岩壁 → 沿近側切線繞過
    var tgtAng = Math.atan2(ty - pit.y, tx - pit.x);
    var stepSign = angDiff(tgtAng, heroAng) >= 0 ? 1 : -1;
    var tangAng = heroAng + stepSign * 0.78;
    var tangR = pit.wallArcR + pit.wallThickR + 70;
    return {
      x: clamp(pit.x + Math.cos(tangAng) * tangR, 70, WORLD.w - 70),
      y: clamp(pit.y + Math.sin(tangAng) * tangR, 80, WORLD.h - 80)
    };
  }
  return { x: tx, y: ty };
}

// v1.2 任務 5 微調：動態塔間巡邏走廊（基準距離＝雙方初始外塔前緣間距，外塔倒後跟隨前推）
function getLanePatrolBounds(h, foeTower) {
  var safePad = 75;
  var ownSign = teamOwnSign(h.team);
  var pushSign = teamPushSign(h.team);
  var enemyTeam = enemyOf(h.team);
  var myOuterS = h.team === "blue" ? 1270 : (LANE.len - 1270);
  var foeOuterS = h.team === "blue" ? (LANE.len - 1270) : 1270;
  var foeOuterAlive = false;
  if (G && G.structures) {
    for (var i = 0; i < G.structures.length; i++) {
      var st = G.structures[i];
      if (!st || st.kind !== "tower" || st.order !== 0) continue;
      var ss = toLaneCoord(st.x, st.y).s;
      if (st.team === h.team) myOuterS = ss;
      else if (st.team === enemyTeam) { foeOuterS = ss; foeOuterAlive = !!st.alive; }
    }
  }
  var myOuterFrontS = myOuterS + pushSign * (TOWER_RANGE + safePad);
  var foeOuterFrontS = foeOuterS + ownSign * (TOWER_RANGE + safePad);
  var basePatrolSpan = Math.max(260, Math.abs(foeOuterFrontS - myOuterFrontS));
  var frontS = (foeTower && foeTower.alive)
    ? (toLaneCoord(foeTower.x, foeTower.y).s + ownSign * (structureRange(foeTower) + safePad))
    : (LANE.midS + pushSign * 420);
  var backS = foeOuterAlive ? myOuterFrontS : (frontS + ownSign * (basePatrolSpan * 0.5));
  if (h.team === "blue") {
    backS = clamp(backS, 360, frontS - 120);
  } else {
    backS = clamp(backS, frontS + 120, LANE.len - 360);
  }
  return { frontS: frontS, backS: backS, basePatrolSpan: basePatrolSpan };
}
// v1.2 任務 5 微調：取得可於塔外安全清兵的非大招長手技能射程（排除 R、位移與純自我增益）
function getSkillSafeClearRange(h, key) {
  if (!h || key === "r") return 0;
  var def = skillDef(h, key);
  if (!def || def.aim === "dash" || def.aim === "self") return 0;
  var pair = h.archetype + ":" + key;
  if (pair === "kong:w" || pair === "peach:w" || pair === "samus:w" || pair === "fox:w" ||
      pair === "sheik:w" || pair === "melee:e" || pair === "assassin:e" || pair === "ranged:e") return 0;
  var reach = def.castRange ? (def.castRange + (def.aimRadius || 0) * 0.5) : (def.aimLength || 0);
  return reach >= 200 ? reach : 0;
}
function getAiDiff(h) {
  if (h && typeof h.aiDiff === "string" && DIFFS[h.aiDiff]) return DIFFS[h.aiDiff];
  if (typeof G !== "undefined" && G) {
    if (G.diff) return G.diff;
    if (G.diffKey && DIFFS[G.diffKey]) return DIFFS[G.diffKey];
  }
  return DIFFS.normal;
}
function updateAI(h, dt) {
  if (!h.alive) return;
  if ((h.skillPoints || 0) > 0) aiSpendSkillPoints(h);   // 任務二十：有點先點（未學技能 castSkill 亦會擋）
  var ai = h.ai, foe = pickAiEnemyHero(h), enemyTeam = enemyOf(h.team);
  var diff = getAiDiff(h);
  /* 任務三十四 AI 隱匿應對：玩家希克煙內隱匿時，AI 不取得精確座標，
     只用隱匿前最後已知位置移動/範圍技覆蓋，不貼身普攻精確鎖定。
     knownFoe 在可見時即敵方英雄本體座標、隱匿時凍結為 lastKnown。 */
  var foeStealthed = !!(foe && foe.alive && (
    (typeof sheikIsStealthed === "function" && sheikIsStealthed(foe)) ||
    (typeof canTeamSee === "function" && !canTeamSee(h.team, foe))
  ));
  if (foe && foe.alive && !foeStealthed) {
    ai.lastKnownX = foe.x; ai.lastKnownY = foe.y; ai.lastKnownAt = G.time;
  }
  var knownFoe = {
    x: foeStealthed && isFinite(ai.lastKnownX) ? ai.lastKnownX : foe.x,
    y: foeStealthed && isFinite(ai.lastKnownY) ? ai.lastKnownY : foe.y
  };
  // v1.2 任務 5 收尾：森喜鋼 Q 蓄滿即放；遭遇近距敵人或塔威脅時立即釋放轉交戰
  if (h.archetype === "kong" && h.kongChargingQ) {
    var kFull = (h.kongChargeTime || 0) >= (h.kongMaxCharge || 1.4) - 0.02;
    var kCloseThreat = getVisibleEnemiesNear(h.team, h.x, h.y, 230).length > 0;
    if (kFull || (kCloseThreat && (h.kongChargeTime || 0) >= 0.25) ||
        (ai.kongReleaseAt && G.time >= ai.kongReleaseAt)) {
      kongReleaseCharge(h);
      ai.kongReleaseAt = 0;
    }
  }
  // v1.2 任務 8：薩姆斯 Q 蓄力控制（高蓄力 >=85% 瞄準發射、超時轉打小兵/野怪或平靜取消、絕不朝空氣盲射）
  if (h.archetype === "samus" && h.samusChargingQ) {
    var sMax = h.samusMaxCharge || 0.90;
    var sRatio = clamp((h.samusChargeTime || 0) / sMax, 0, 1);
    var sReady = sRatio >= 0.85;
    var sFull = sRatio >= 0.98;
    var sEnemies220 = getVisibleEnemiesNear(h.team, h.x, h.y, 220);
    var sEnemies420 = getVisibleEnemiesNear(h.team, h.x, h.y, 420);
    var sHeroTarget = null;
    if (foe && foe.alive && !foeStealthed && dist(h, knownFoe) <= 435) {
      sHeroTarget = { x: knownFoe.x, y: knownFoe.y, hp: foe.hp, _velX: foe._velX || 0, _velY: foe._velY || 0 };
    } else {
      var sHeroPool = getVisibleEnemiesNear(h.team, h.x, h.y, 435);
      if (sHeroPool.length > 0) {
        var lowHero = sHeroPool[0];
        for (var shi = 1; shi < sHeroPool.length; shi++) {
          if (sHeroPool[shi].hp < lowHero.hp) lowHero = sHeroPool[shi];
        }
        sHeroTarget = lowHero;
      }
    }
    var samusLeadAngle = function (tgt) {
      var leadT = clamp(dist(h, tgt) / 720, 0, 0.45);
      var lx = tgt.x + (tgt._velX || 0) * leadT;
      var ly = tgt.y + (tgt._velY || 0) * leadT;
      return Math.atan2(ly - h.y, lx - h.x) + (aiRand() * 2 - 1) * (diff.aimErr || 0.15);
    };
    var sHpPct = h.hp / Math.max(1, h.maxHp);
    var estQDmg = (210 + 0.42 * heroStats(h).ap + sRatio * (420 + 0.66 * heroStats(h).ap)) * skillRankMul(h, "q") * 0.85;
    var canKillWithQ = !!(sHeroTarget && sHeroTarget.hp <= estQDmg);
    if (sRatio < 0.85 && sEnemies420.length >= 2 && h.cds.r <= 0 && h.mp >= skillDef(h, "r").mana) {
      interruptSamusCharge(h);
    } else if (sHpPct < 0.25 && sEnemies220.length > 0) {
      if (sHeroTarget) samusReleaseCharge(h, samusLeadAngle(sHeroTarget));
      else interruptSamusCharge(h);
      ai.samusReleaseAt = 0;
    } else if (canKillWithQ || (sReady && sHeroTarget)) {
      samusReleaseCharge(h, samusLeadAngle(sHeroTarget));
      ai.samusReleaseAt = 0;
    } else if (sFull && ((h.samusHoldTime || 0) >= 2.2 || (ai.samusReleaseAt && G.time >= ai.samusReleaseAt))) {
      var sUnit = null, sUnitD = 435;
      for (var smi = 0; smi < G.minions.length; smi++) {
        var sm = G.minions[smi];
        if (!sm.alive || sm.team === h.team) continue;
        var smd = dist(h, sm);
        if (smd < sUnitD) { sUnitD = smd; sUnit = sm; }
      }
      if (!sUnit && G.monsters) {
        for (var sji = 0; sji < G.monsters.length; sji++) {
          var sj = G.monsters[sji];
          if (!sj || !sj.alive) continue;
          var sjd = dist(h, sj);
          if (sjd < sUnitD) { sUnitD = sjd; sUnit = sj; }
        }
      }
      if (sUnit) {
        samusReleaseCharge(h, Math.atan2(sUnit.y - h.y, sUnit.x - h.x));
      } else {
        interruptSamusCharge(h);
      }
      ai.samusReleaseAt = 0;
    }
  }
  if (isStunned(h) || isSleeping(h)) return;
  // 任務二十八 AI 薩姆斯 R 雷射（二十九轉速 2.5）：鎖移動，平滑轉向追蹤目標
  if (h.samusBeam) {
    h.moving = false;
    if (foe.alive)
      h.samusBeam.targetAngle = Math.atan2(knownFoe.y - h.y, knownFoe.x - h.x);   // 隱匿時只掃最後位置
    return;
  }
  if (G.training && G.train.aiMode !== "normal") { h.moving = false; return; }  // 木樁/關閉
  if (h.recallActive) { h.moving = false; return; }   // 任務二十四：AI 回城吟唱原地站定，被打斷後下幀走路撤退
  if (h.peachChannelR) { h.moving = false; return; }   // 任務二十六：碧姬 R 吟唱鎖移動
  if (h.meleeRWindup || h.yoneRWindup || h.brickEWindup || h.brickRChannel || h.brickHookActive || (h.castLockTimer || 0) > 0) { h.moving = false; return; }   // 任務六十五/六十六/六十七/六十八：前搖/引導/出鉤與施法硬直鎖移動
  ai.think -= dt;
  var hpRatio = h.hp / h.maxHp;
  var mpRatio = h.maxMp > 0 ? h.mp / h.maxMp : 1;
  var lowManaThresh = (typeof AI_LOW_MANA_RATIO === "number") ? AI_LOW_MANA_RATIO : 0.20;
  var clearManaThresh = (typeof AI_CLEAR_MIN_MANA_RATIO === "number") ? AI_CLEAR_MIN_MANA_RATIO : 0.25;
  var exitHp = (typeof AI_FOUNTAIN_EXIT_HP === "number") ? AI_FOUNTAIN_EXIT_HP : 0.99;
  var exitMp = (typeof AI_FOUNTAIN_EXIT_MP === "number") ? AI_FOUNTAIN_EXIT_MP : 0.99;
  var campCommitHp = (typeof AI_CAMP_COMMIT_HP === "number") ? AI_CAMP_COMMIT_HP : 0.50;
  var teamPlan = getTeamPlan(h.team);
  if (teamPlan.mode === "teamfight" && teamPlan.focusTarget && teamPlan.focusTarget.alive &&
      dist(h, teamPlan.focusTarget) <= 780) {
    foe = teamPlan.focusTarget;
    foeStealthed = !isEnemyVisibleToTeam(h.team, foe);
    if (!foeStealthed) {
      ai.lastKnownX = foe.x; ai.lastKnownY = foe.y; ai.lastKnownAt = G.time;
      knownFoe = { x: foe.x, y: foe.y };
    }
  } else if (teamPlan.mode === "dragon" && teamPlan.dragonFocus === "fight" &&
      teamPlan.focusTarget && teamPlan.focusTarget.alive && dist(h, teamPlan.focusTarget) <= 780) {
    foe = teamPlan.focusTarget;
    foeStealthed = !isEnemyVisibleToTeam(h.team, foe);
    if (!foeStealthed) {
      ai.lastKnownX = foe.x; ai.lastKnownY = foe.y; ai.lastKnownAt = G.time;
      knownFoe = { x: foe.x, y: foe.y };
    }
  }
  var myNexus = nexusOf(h.team);
  var myFountain = FOUNTAIN_POS[h.team], enemyFountain = FOUNTAIN_POS[enemyTeam];
  var myTower = frontStructure(h.team);
  var foeTower = frontStructure(enemyTeam);
  var arch = h.archetype;
  var meleeLike = isMeleeLike(h);
  function tryAiCast(key, aimObj) {
    if (key === "q" && h.archetype === "samus" && h.samusChargingQ) return false;
    if (key === "q" && h.archetype === "kong" && h.kongChargingQ) return false;
    if (G.time < (ai.nextSkillAt || 0)) return false;
    if (castSkill(h, key, aimObj)) {
      ai.nextSkillAt = G.time + (diff.comboDelay || 0);
      return true;
    }
    return false;
  }

  /* 任務四十六優先級重整（每幀評估，確保不白扛塔與追擊/撤退不衝突）：
     1. 最高優先：被塔鎖定或無兵在塔圈內且無確定進塔斬殺把握 → 立即出塔撤退。
     2. 第二優先：自身危險殘血且無確定收頭把握 → 優先撤退回補。
     3. 第三優先：敵方殘血進斬殺線且自身安全 → 追擊收頭。
     4. 一般狀態：對線消耗／搶尾兵／拉打（受 0.35s stateLockUntil 保護防抖）。 */
  var threat = getEnemyTowerThreat(h);
  var underEmptyTower = !!(threat && threat.inRange && !threat.hasMinionTank);
  var ownSign = teamOwnSign(h.team);     // 沿 s 軸撤回己方（紅 +1 / 藍 -1）
  var pushSign = teamPushSign(h.team);   // 沿 s 軸推向敵方（紅 -1 / 藍 +1）
  var aiRange = heroStats(h).range;
  var engageRange = (arch === "mage" || arch === "samus") ? 540 : (meleeLike ? 540 : (arch === "peach" ? 500 : 450));
  var pHpRatio = foe.maxHp > 0 ? foe.hp / foe.maxHp : 1;
  var distToPlayer = foe.alive ? dist(h, knownFoe) : 1e9;
  var execP = diff.execP || 0.22, execMe = diff.execMe || 0.42;
  var baseRetreat = arch === "tank" ? 0.30 : ((arch === "mage" || arch === "samus") ? 0.42 : 0.37);
  var retreatAt = clamp(baseRetreat + (diff.retreatBonus || 0), 0.22, 0.58);
  var criticalHp = retreatAt * 0.65;
  var foeInFountainBan = foe.alive &&
    distXY(knownFoe.x, knownFoe.y, enemyFountain.x, enemyFountain.y) < FOUNTAIN_BAN_R;
  var canExecute = !foeStealthed && !foeInFountainBan && foe.alive && pHpRatio < execP &&
    distToPlayer <= aiRange + 55 && hpRatio > execMe;
  var canDiveKill = canExecute && !(threat && threat.tower.stackTarget === h && threat.tower.stackCount >= 2) &&
    hpRatio > Math.max(execMe, 0.32);
  var confirmedKill = !foeStealthed && !foeInFountainBan && foe.alive && pHpRatio < execP * 0.72 &&
    distToPlayer <= aiRange + 35 && hpRatio > criticalHp && !underEmptyTower &&
    !(threat && threat.isTargetingMe);
  var execIntent = !foeStealthed && !foeInFountainBan && foe.alive && pHpRatio < execP &&
    hpRatio > execMe && (!underEmptyTower || canDiveKill);
  // v1.2 任務 5 微調：兵進塔＋人數優勢時允許進塔開打（叠傷 >= 2 或血量不健康仍須拉出重置仇恨）
  var towerStackTooHigh = !!(threat && threat.tower.stackTarget === h && threat.tower.stackCount >= 2);
  var diveTowerRef = (foeTower && foeTower.alive && !structureInvulnerable(foeTower)) ? foeTower : null;
  var diveMinionsUnder = !!(diveTowerRef && G.minions.some(function (m) {
    return m.alive && m.team === h.team && dist(m, diveTowerRef) <= structureRange(diveTowerRef) + 30;
  }));
  var diveAlliesAtTower = diveMinionsUnder ? G.heroes.filter(function (al) {
    return al && al.alive && al.team === h.team &&
      al.hp / Math.max(1, al.maxHp) > retreatAt &&
      dist(al, diveTowerRef) <= structureRange(diveTowerRef) + 260;
  }).length : 0;
  var diveEnemiesAtTower = diveMinionsUnder ? getVisibleEnemiesNear(h.team, diveTowerRef.x, diveTowerRef.y, structureRange(diveTowerRef) + 220).length : 0;
  var hasTowerDiveAdvantage = !!(diveMinionsUnder && diveEnemiesAtTower > 0 &&
    diveAlliesAtTower > diveEnemiesAtTower &&
    hpRatio > Math.max(retreatAt + 0.08, 0.45) && !towerStackTooHigh);
  // 最高優先：只要被塔鎖定或無兵在塔圈內且非確定強殺/人數優勢越塔，一律撤離塔圈
  var towerRetreat = !!(threat && (
    underEmptyTower ? !canDiveKill :
    (threat.isTargetingMe && !canDiveKill && !(hasTowerDiveAdvantage && !towerStackTooHigh && hpRatio > Math.max(retreatAt + 0.08, 0.48)))
  ));
  var noHeroAggro = foeInFountainBan || towerRetreat || !!(threat &&
    threat.dist < threat.range + 10 && !threat.hasMinionTank && !canDiveKill);
  /* 任務二十四 AI 三鍵（每幀判定，依難度控制躲招與閃現）：
     瞬移：hp<28% 且敵人 240 內威脅，或僅困難/地獄在高閃避率下躲大招紅圈；
     恢復：hp<68% 且距敵 >300 或脫戰（4 秒未受英雄傷）且不在泉水圈；
     回城：hp<35%、距自家泉水 >650、不在敵塔威脅、距敵 >520、周圍 260 無敵方小兵。 */
  if (!kongLocked(h) && !h.kongChargingQ && !h.samusChargingQ) {
    var utilDanger = (diff.dashDodge && diff.dodgeChance >= 0.7) && G.aoes.some(function (a) {
      return a.kind === "meteor" && a.team === enemyTeam && !a.fired &&
             distXY(a.x, a.y, h.x, h.y) < a.r;
    });
    if ((hpRatio < 0.28 && foe.alive && distToPlayer <= 240) ||
        (utilDanger && aiRand() < (diff.dodgeChance || 0))) {
      var toFountain = Math.atan2(myFountain.y - h.y, myFountain.x - h.x);
      var flickAngles = [toFountain, toFountain + 0.6, toFountain - 0.6,
                         toFountain + 1.2, toFountain - 1.2];
      for (var fai = 0; fai < flickAngles.length; fai++) {
        var flx = clamp(h.x + Math.cos(flickAngles[fai]) * FLICKER_DIST, 46, WORLD.w - 46);
        var fly = clamp(h.y + Math.sin(flickAngles[fai]) * FLICKER_DIST, 60, WORLD.h - 60);
        if (distXY(flx, fly, enemyFountain.x, enemyFountain.y) < FOUNTAIN_BAN_R) continue;
        if (castFlicker(h, flickAngles[fai])) break;
      }
    }
    if (hpRatio < 0.68 && h.hp < h.maxHp &&
        distXY(h.x, h.y, myFountain.x, myFountain.y) > FOUNTAIN_R &&
        ((!foe.alive || distToPlayer > 300) || G.time - h.lastHeroDamagedAt > 4))
      castRecovery(h);
    var enemiesNearRecall = getVisibleEnemiesNear(h.team, h.x, h.y, 520);
    var wantLowManaRecall = mpRatio < lowManaThresh && !confirmedKill &&
      !(teamPlan.mode === "dragon" && teamPlan.dragonFocus === "finish" && teamPlan.canFinishDragonIn1s);
    if ((hpRatio < 0.35 || wantLowManaRecall) && G.time >= (ai.recallRetryAt || 0) &&
        distXY(h.x, h.y, myFountain.x, myFountain.y) > 650 &&
        !(threat && threat.inRange) && !towerRetreat &&
        enemiesNearRecall.length === 0 &&
        !G.minions.some(function (m) {
          return m.alive && m.team !== h.team && dist(m, h) <= 260;
        }) &&
        !(G.monsters || []).some(function (jm) {
          return jm && jm.alive && jm.aggro === h && dist(jm, h) <= 260;
        })) {
      if (castRecall(h)) { h.moving = false; return; }
    }
  }
  /* v1.2 任務 5 補強：退回敵方防禦塔射程外的安全距離（不回頭貼著遠方己方小兵排隊） */
  var waveFallback = function () {
    if (foeTower && foeTower.alive) {
      return lanePoint(toLaneCoord(foeTower.x, foeTower.y).s +
        ownSign * (structureRange(foeTower) + 82), ai.strafeDir * 28);
    }
    if (myTower) return lanePoint(toLaneCoord(myTower.x, myTower.y).s +
      ownSign * (myTower.kind === "nexus" ? -140 : 120), 0);
    return lanePoint(LANE.midS + ownSign * 60, 0);
  };

  /* 防卡死偵測（在史詩龍坑周邊時，連 retreat / chase 也啟用偵測） */
  var movedDist = distXY(h.x, h.y, ai.lastX, ai.lastY);
  var wantMove = distXY(h.x, h.y, ai.tx, ai.ty) > 35;
  var atOwnFountain = distXY(h.x, h.y, myFountain.x, myFountain.y) <= FOUNTAIN_R + 30;
  var hasTargetInRange = !!nearestEnemyUnit(h, aiRange + 30, true);
  var trading = foe.alive && distToPlayer <= aiRange + 40;
  var nearPitNow = (typeof isNearEpicPit === "function") && isNearEpicPit(h.x, h.y, 48);
  var canStuckCheck = wantMove && !atOwnFountain && !towerRetreat && !kongLocked(h) &&
    G.time >= (h.attackLockUntil || 0) && G.time >= ai.unstuckUntil &&
    (nearPitNow || (ai.state !== "heal" && ai.state !== "retreat" && !trading && !hasTargetInRange));
  if (canStuckCheck) {
    if (movedDist < 6 * dt) ai.stuckT += dt; else ai.stuckT = 0;
    if (ai.stuckT >= (nearPitNow ? 0.45 : 0.90)) {
      ai.stuckT = 0;
      ai.unstuckUntil = G.time + 0.55;
      ai.unstuckDirY = toLaneCoord(h.x, h.y).d < 0 ? -1 : 1;
    }
  } else if (!wantMove || (hasTargetInRange && !nearPitNow)) ai.stuckT = 0;
  var edgeDist = foeTower ? dist(h, foeTower) : 1e9;
  var edgeRange = foeTower ? structureRange(foeTower) : TOWER_RANGE;
  if (ai.state === "push" && !towerRetreat && !canDiveKill && !kongLocked(h) &&
      edgeDist >= edgeRange - 12 && edgeDist <= edgeRange + 48 &&
      !hasTargetInRange && !trading && G.time >= ai.unstuckUntil) {
    if (movedDist < 6 * dt) ai.edgeStuckT += dt; else ai.edgeStuckT = 0;
    if (ai.edgeStuckT >= 0.65) {
      ai.edgeStuckT = 0;
      ai.edgeRetreatUntil = G.time + 1.2;
    }
  } else ai.edgeStuckT = 0;
  ai.lastX = h.x; ai.lastY = h.y;

  if (ai.think <= 0) {
    var rMin = diff.reactMin || diff.react || 0.35;
    var rMax = diff.reactMax || rMin;
    ai.think = rMin + aiRand() * Math.max(0, rMax - rMin);
    aiBuy(h);
    // 塔傷疊層危險：被敵塔連打疊到 3 層以上就撤出塔範圍
    var stackDanger = foeTower &&
      foeTower.currentTarget === h && foeTower.stackTarget === h && foeTower.stackCount >= 3;
    var foeTowerDanger = foeTower &&
      dist(knownFoe, foeTower) < structureRange(foeTower) + 33 &&
      !G.minions.some(function (m) { return m.alive && m.team === h.team && dist(m, foeTower) <= structureRange(foeTower) + 30; });
    var foeTowerAlive = !!(foeTower && foeTower.alive && !structureInvulnerable(foeTower));
    var allyMinionsUnderFoeTower = foeTowerAlive && G.minions.some(function (m) {
      return m.alive && m.team === h.team && dist(m, foeTower) <= structureRange(foeTower) + 30;
    });
    var allyWaveNearFoeTower = foeTowerAlive && G.minions.some(function (m) {
      return m.alive && m.team === h.team && dist(m, foeTower) <= structureRange(foeTower) + 280;
    });
    var foeDeadPushWindow = foeTowerAlive && !foe.alive && G.minions.some(function (m) {
      return m.alive && m.team === h.team && dist(m, foeTower) <= 1050;
    });
    var hasPushPriority = foeTowerAlive && !stackDanger && (allyMinionsUnderFoeTower || foeDeadPushWindow ||
      (allyWaveNearFoeTower && (dist(h, foeTower) < 780 || pHpRatio < 0.45)));

    var enemyMinionsNearMyTower = G.minions.some(function (m) {
      if (!m.alive || m.team !== enemyTeam) return false;
      if (myTower && dist(m, myTower) < 580) return true;
      var ms = toLaneCoord(m.x, m.y).s;
      return (ms - LANE.midS) * ownSign > -80;
    });
    var laneWaveNearMe = G.minions.some(function (m) {
      if (!m.alive || m.team !== enemyTeam) return false;
      if (dist(h, m) < 540) return true;
      var ms = toLaneCoord(m.x, m.y).s;
      if ((ms - LANE.midS) * ownSign <= -140) return false;
      return G.minions.some(function (am) {
        return am.alive && am.team === h.team && dist(am, m) < 420;
      });
    });
    var nearFoeTowerPush = foeTowerAlive && dist(h, foeTower) < 680 && allyWaveNearFoeTower;
    var waveClearedAndSafe = !enemyMinionsNearMyTower && !laneWaveNearMe && !hasPushPriority && !nearFoeTowerPush;

    // v1.2 任務 5：每幀即時閃避大型警示招與敵方技能投射物
    var rtWarn = findEnemyWarningThreat(h) || findIncomingSkillshotThreat(h);
    if (rtWarn && !towerRetreat && !kongLocked(h) && !h.kongChargingQ && !h.samusChargingQ &&
        G.time >= (ai.dodgeCheckAt || 0)) {
      ai.dodgeCheckAt = G.time + (rtWarn.isMajor ? 0.30 : 0.55);
      var dodgeProb = rtWarn.isMajor
        ? Math.max(0.75, Math.min(0.98, (diff.dodgeChance || 0) + 0.65))
        : (diff.dodgeChance || 0);
      if (aiRand() < dodgeProb) {
        var dodgeAngRt = (typeof rtWarn.dodgeAngle === "number")
          ? rtWarn.dodgeAngle
          : Math.atan2(h.y - rtWarn.y, h.x - rtWarn.x);
        var escKeyRt = (arch === "kong" || arch === "samus" || arch === "fox" || arch === "sheik" || arch === "tank") ? "w" : "e";
        if (arch === "assassin" && h.yoneE) {
          tryAiCast("e", { angle: dodgeAngRt, x: h.x, y: h.y });
        } else if (arch !== "mage" && (diff.dashDodge || rtWarn.isMajor) && h.cds[escKeyRt] <= 0 && h.mp >= skillDef(h, escKeyRt).mana) {
          tryAiCast(escKeyRt, { angle: dodgeAngRt, x: h.x, y: h.y });
        } else {
          ai.dodgeTx = clamp(h.x + Math.cos(dodgeAngRt) * Math.max(92, rtWarn.r || 92), 120, WORLD.w - 120);
          ai.dodgeTy = clamp(h.y + Math.sin(dodgeAngRt) * Math.max(92, rtWarn.r || 92), 90, WORLD.h - 90);
          ai.dodgeMoveUntil = G.time + 0.32;
        }
      }
    }
    var nearEnemies520 = getVisibleEnemiesNear(h.team, h.x, h.y, 520).filter(function (e) {
      return !isUnitUnderEmptyEnemyTower(h.team, e);
    });
    var travelBlockedByCombat = G.time < (ai.travelBreakUntil || 0) ||
      ((ai.travelBreakUntil || 0) > 0 && (G.time - ai.travelBreakUntil) < 3.0 && nearEnemies520.length > 0);
    var interceptRange = Math.max(420, aiRange + 40);
    var interceptFoesNow = getVisibleEnemiesNear(h.team, h.x, h.y, interceptRange).filter(function (e) {
      return !isUnitUnderEmptyEnemyTower(h.team, e);
    });
    var hitEnRouteNow = (G.time - (h.lastHeroDamagedAt || -99)) < 1.5 && nearEnemies520.length > 0;
    var alliesNearMeCount = G.heroes.filter(function (al) {
      return al && al.alive && al.team === h.team && dist(al, h) <= 580;
    }).length;
    var dragonFinishClose = !!(teamPlan.mode === "dragon" && teamPlan.dragonFocus === "finish" &&
      teamPlan.canFinishDragonIn1s && G.epicMonster && dist(h, G.epicMonster) <= 420);
    // 狀態機（嚴格依 4 層優先級 + v1.2 任務 5 團隊協同／低魔／50% 野怪收尾／趕路遇敵攔截／滿血滿魔出泉水）
    if (ai.state === "retreat" || ai.state === "heal") {
      if (hpRatio >= exitHp && mpRatio >= exitMp) { ai.state = "push"; ai.stateLockUntil = G.time + 0.35; }
    } else if ((hpRatio < retreatAt && !confirmedKill) || (stackDanger && hpRatio < 0.78)) {
      // 優先級 2：自身危險殘血撤退（繞過 stateLockUntil）
      ai.state = "retreat";
      var dashKey = (arch === "kong" || arch === "samus" || arch === "fox" || arch === "sheik" || arch === "tank") ? "w" : "e";
      if (arch === "assassin" && h.yoneE) {
        tryAiCast("e", { angle: h.facing, x: h.x, y: h.y });
      } else if (arch !== "mage" && (diff.dashDodge || hpRatio < criticalHp) && h.cds[dashKey] <= 0 && h.mp >= skillDef(h, dashKey).mana && foe.alive && dist(h, knownFoe) < 340)
        tryAiCast(dashKey, { angle: Math.atan2(myFountain.y - h.y, myFountain.x - h.x), x: myFountain.x, y: myFountain.y });
      if ((arch === "peach" || arch === "fox" || arch === "mage") && h.cds.e <= 0 && h.mp >= skillDef(h,'e').mana)
        tryAiCast("e", { angle: h.facing, x: h.x, y: h.y });
      if (arch !== "assassin" && arch !== "ranged" && arch !== "kong" && arch !== "peach" && arch !== "samus" && arch !== "fox" && arch !== "sheik" && arch !== "mage" && h.cds.w <= 0 && h.mp >= skillDef(h,'w').mana &&
          ((foe.alive && dist(h, knownFoe) < 230) || nearestEnemyUnit(h, 200, false) || arch === "tank"))
        tryAiCast("w", { angle: Math.atan2(knownFoe.y - h.y, knownFoe.x - h.x), x: knownFoe.x, y: knownFoe.y });
    } else if (mpRatio < lowManaThresh && !confirmedKill &&
               !(teamPlan.mode === "dragon" && teamPlan.dragonFocus === "finish" && teamPlan.canFinishDragonIn1s)) {
      var ownBlueMon = null;
      if (!isTankOrSupport(h) && !travelBlockedByCombat && hpRatio >= 0.52 && h.level >= 3) {
        (G.monsters || []).forEach(function (candB) {
          if (!candB || !candB.alive || candB.isEpic || candB.side !== h.team || candB.campType !== "blue") return;
          if (getVisibleEnemiesNear(h.team, candB.x, candB.y, 440).length === 0) ownBlueMon = candB;
        });
      }
      if (ownBlueMon) {
        ai.state = "jungle";
        ai.jungleTarget = ownBlueMon;
        ai.stateLockUntil = G.time + 0.45;
      } else {
        ai.state = "retreat";
      }
    } else if (teamPlan.mode === "dragon" && G.epicMonster && G.epicMonster.alive &&
               hpRatio >= (teamPlan.canFinishDragonIn1s ? 0.25 : 0.42) &&
               (dragonFinishClose || !travelBlockedByCombat)) {
      if (!dragonFinishClose && dist(h, G.epicMonster) > 300 && (interceptFoesNow.length > 0 || hitEnRouteNow)) {
        ai.travelBreakUntil = G.time + 1.8;
        ai.jungleTarget = null;
        var dOutnum = (nearEnemies520.length >= alliesNearMeCount + 2) ||
          (nearEnemies520.length > alliesNearMeCount && hpRatio < 0.65) ||
          (hpRatio < retreatAt + 0.08);
        ai.state = dOutnum ? "retreat" : "push";
        ai.stateLockUntil = G.time + 0.5;
      } else {
        ai.state = "jungle";
        ai.jungleTarget = G.epicMonster;
        ai.stateLockUntil = G.time + 0.35;
      }
    } else if (!towerRetreat && !foeStealthed && !foeInFountainBan && foe.alive &&
               pHpRatio < execP && hpRatio > execMe && distToPlayer <= engageRange + 140 &&
               (!foeTowerDanger || canDiveKill)) {
      // 優先級 3：敵方殘血且自身安全 → 追擊收頭
      ai.state = "chase";
      ai.stateLockUntil = G.time + 0.35;
    } else if (ai.state === "chase") {
      if (towerRetreat || !foe.alive || foeStealthed || foeInFountainBan ||
          pHpRatio >= execP + 0.08 || hpRatio <= execMe || distToPlayer > engageRange + 190 ||
          (foeTowerDanger && !canDiveKill)) {
        ai.state = "push";
        ai.stateLockUntil = G.time + 0.35;
      }
    } else if (ai.state === "jungle") {
      var mon0 = ai.jungleTarget;
      var monHpPct = mon0 ? (mon0.hp / Math.max(1, mon0.maxHp)) : 1;
      var isEnRoute = !!(mon0 && mon0.alive && dist(h, mon0) > 300);
      if (isEnRoute && !dragonFinishClose && (interceptFoesNow.length > 0 || hitEnRouteNow)) {
        // v1.2 任務 5 微調：趕路途中遇敵攔截 → 依人數／血量轉頭接戰或後撤，並設防抖冷卻
        ai.travelBreakUntil = G.time + 1.8;
        ai.jungleTarget = null;
        var jOutnum = (nearEnemies520.length >= alliesNearMeCount + 2) ||
          (nearEnemies520.length > alliesNearMeCount && hpRatio < 0.65) ||
          (hpRatio < retreatAt + 0.08);
        ai.state = jOutnum ? "retreat" : "push";
        ai.stateLockUntil = G.time + 0.5;
      } else {
        var dragonKeepGoing = !!(mon0 && mon0.isEpic && teamPlan.mode === "dragon");
        var monAlmostDead = !!(mon0 && mon0.alive && (
          mon0.isEpic ? (teamPlan.canFinishDragonIn1s || monHpPct <= 0.22) : (monHpPct <= campCommitHp)
        ));
        var hitByHeroNow = foe.alive && (G.time - (h.lastHeroDamagedAt || -99)) < 1.2 && dist(h, knownFoe) < 420;
        var enemyClosing = !!(mon0 && getVisibleEnemiesNear(h.team, mon0.x, mon0.y, mon0.isEpic ? 520 : 380).length > 0 &&
          (mon0.isEpic ? (teamPlan.dragonFocus !== "finish") : (hpRatio < 0.72 || hpRatio < pHpRatio - 0.10)));
        var towerEmergency = !!(myTower && G.minions.some(function (m) { return m.alive && m.team === enemyTeam && dist(m, myTower) < 440; }));
        if (!mon0 || !mon0.alive ||
            (!dragonKeepGoing && hpRatio < criticalHp) ||
            (mon0.isEpic ? (!dragonKeepGoing && hpRatio < 0.42) : (!monAlmostDead && hpRatio < 0.48)) ||
            (mon0.isEpic ? (teamPlan.mode !== "dragon") :
              ((hitByHeroNow || enemyClosing) && !monAlmostDead) ||
              (towerEmergency && !monAlmostDead) ||
              (enemyMinionsNearMyTower && !monAlmostDead) ||
              (hasPushPriority && !monAlmostDead))) {
          ai.state = (hpRatio < retreatAt + 0.06 || ((enemyClosing || hitByHeroNow) && hpRatio < 0.55)) ? "retreat" : "push";
          ai.jungleTarget = null;
          ai.stateLockUntil = G.time + 0.4;
        }
      }
    } else if (G.time >= (ai.stateLockUntil || 0)) {
      ai.state = "push";
      ai.jungleTarget = null;
      var canCheckCamp = !isTankOrSupport(h) && !travelBlockedByCombat && teamPlan.mode === "push" &&
        waveClearedAndSafe && hpRatio > 0.65 && h.level >= 2 && (diff.kiteChance || 0.5) >= 0.25;
      if (canCheckCamp) {
        var bestMon = null, bestMonScore = -1e9;
        var isApHero = arch === "mage" || arch === "peach" || arch === "samus";
        (G.monsters || []).forEach(function (cand) {
          if (!cand || !cand.alive || cand.isEpic) return;
          if (cand.id && teamPlan.claimedCamps && teamPlan.claimedCamps[cand.id] && teamPlan.claimedCamps[cand.id] !== h.heroId) return;
          var dCand = dist(h, cand);
          if (dCand > 1350) return;
          var ownSide = cand.side === h.team;
          if (!ownSide && ((diff.kiteChance || 0) < 0.85 || hpRatio < 0.78)) return;
          if (cand.campType !== "small" && (h.level < 3 || hpRatio < 0.68)) return;
          var foesAtCamp = getVisibleEnemiesNear(h.team, cand.x, cand.y, ownSide ? 420 : 650);
          if (foesAtCamp.length > 0 && foesAtCamp[0].hp / Math.max(1, foesAtCamp[0].maxHp) >= hpRatio - 0.25) return;
          var sc = (ownSide ? 180 : 0) - dCand * 0.25 +
            (cand.campType === "blue" && isApHero ? 90 : 0) +
            (cand.campType === "red" && !isApHero ? 90 : 0) +
            (cand.campType === "small" && hpRatio < 0.75 ? 70 : 0);
          if (sc > bestMonScore) { bestMonScore = sc; bestMon = cand; }
        });
        if (bestMon && aiRand() < 0.45) {
          ai.state = "jungle";
          ai.jungleTarget = bestMon;
          ai.stateLockUntil = G.time + 0.5;
          if (bestMon.id && teamPlan.claimedCamps) teamPlan.claimedCamps[bestMon.id] = h.heroId;
        }
      }
    }

    // 目標位置
    if (ai.state === "retreat" || ai.state === "heal") {
      ai.tx = myFountain.x; ai.ty = myFountain.y;
      if (distXY(h.x, h.y, myFountain.x, myFountain.y) <= FOUNTAIN_R) ai.state = "heal";
    } else if (ai.state === "jungle" && ai.jungleTarget && ai.jungleTarget.alive) {
      var jt = ai.jungleTarget;
      if (jt.isEpic) {
        var eAnchorD = meleeLike ? 60 : Math.min(145, aiRange * 0.72);
        var eMouth = (typeof getEpicPit === "function" && G.epic)
          ? getEpicPit(G.epic.pitIndex).mouthAngle
          : (jt.facing || 0);
        var eGoal = steerAroundEpicPit(h, jt.homeX + Math.cos(eMouth) * eAnchorD, jt.homeY + Math.sin(eMouth) * eAnchorD);
        ai.tx = eGoal.x;
        ai.ty = eGoal.y;
      } else {
        var hc = toLaneCoord(jt.homeX, jt.homeY);
        var mp = lanePoint(hc.s + ownSign * (meleeLike ? 52 : Math.min(140, aiRange * 0.72)), hc.d + (hc.d < 0 ? 18 : -18));
        ai.tx = mp.x; ai.ty = mp.y;
      }
      if (mpRatio > clearManaThresh && h.cds.q <= 0 && h.mp >= skillDef(h,'q').mana &&
          dist(h, jt) < (meleeLike ? 175 : 460)) {
        if (tryAiCast("q", { angle: Math.atan2(jt.y - h.y, jt.x - h.x),
                            x: jt.x, y: jt.y }) && arch === "samus")
          ai.samusReleaseAt = G.time + (h.samusMaxCharge || 0.90) + 0.15;
      }
      if (arch === "tank" && hpRatio < 0.75 && h.cds.w <= 0 && h.mp >= skillDef(h,'w').mana)
        tryAiCast("w", { angle: h.facing, x: h.x, y: h.y });
      if (mpRatio > clearManaThresh && dist(h, jt) < (meleeLike ? 190 : 440)) {
        var jtAng = Math.atan2(jt.y - h.y, jt.x - h.x);
        // 希克清野只用 Q 疊層＋普攻，不亂交進場位移 W
        if ((arch === "ranged" || arch === "mage" || arch === "melee" || arch === "peach" || arch === "samus") &&
            h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana) {
          tryAiCast("w", { angle: jtAng, x: jt.x, y: jt.y });
        } else if ((arch === "melee" || arch === "kong" || arch === "fox" || arch === "ranged" || arch === "samus") &&
            h.cds.e <= 0 && h.mp >= skillDef(h, "e").mana) {
          tryAiCast("e", { angle: jtAng, x: jt.x, y: jt.y });
        }
      }
    } else {
      // v1.2 任務 5 補強：移除硬性「跟在己方小兵後方」站位，改為主動對線清兵與塔外安全待機
      var underEnemyTowerSafe = !!(foe && foe.alive && !foeStealthed &&
        isUnitUnderEmptyEnemyTower(h.team, knownFoe) && !canDiveKill);
      var playerNear = foe.alive && !foeStealthed && !underEnemyTowerSafe &&
        dist(h, knownFoe) < (ai.state === "chase" ? engageRange + 150 : engageRange);
      var enemyPressure = !!(myTower && G.minions.some(function (m) {
        return m.alive && m.team === enemyTeam && dist(m, myTower) < 430;
      }));
      var preferTowerNow = allyMinionsUnderFoeTower && !stackDanger && !execIntent && !hasTowerDiveAdvantage &&
        (!foe.alive || pHpRatio >= 0.45) && dist(h, foeTower) < structureRange(foeTower) + 120;
      var foesNearMe = getVisibleEnemiesNear(h.team, h.x, h.y, 560).length;
      var alliesNearMe = G.heroes.filter(function (al) {
        return al && al.alive && al.team === h.team && dist(al, h) <= 580;
      }).length;
      var outnumberedPullBack = !execIntent && ((foesNearMe >= alliesNearMe + 2) || (foesNearMe > alliesNearMe && hpRatio < 0.55));
      var safeEnemyMinion = null, safeMinScore = 1e9;
      G.minions.forEach(function (m) {
        if (!m.alive || m.team === h.team) return;
        if (foeTower && foeTower.alive && dist(m, foeTower) <= structureRange(foeTower) + 28 && !allyMinionsUnderFoeTower) return;
        var md = dist(h, m);
        if (md > 680) return;
        var sc = md - (meleeLike && m.hp <= basicDamageOf(h) * 1.2 && md <= 420 ? 500 : 0);
        if (sc < safeMinScore) { safeMinScore = sc; safeEnemyMinion = m; }
      });
      if (outnumberedPullBack && myTower) {
        var backP = lanePoint(toLaneCoord(myTower.x, myTower.y).s +
          ownSign * (myTower.kind === "nexus" ? -120 : 120), ai.strafeDir * 32);
        ai.tx = backP.x; ai.ty = backP.y;
      } else if (playerNear && !preferTowerNow && !foeInFountainBan && (hpRatio > 0.4 || execIntent || ai.state === "chase")) {
        var wallBetweenFoe = false;
        if (typeof EPIC_PITS !== "undefined" && EPIC_PITS) {
          for (var wpi = 0; wpi < EPIC_PITS.length; wpi++) {
            if (segmentHitsPitWall(h.x, h.y, knownFoe.x, knownFoe.y, EPIC_PITS[wpi], h.r || 24)) {
              wallBetweenFoe = true;
              break;
            }
          }
        }
        if (wallBetweenFoe) {
          // 目標在岩壁另一側：直接以敵人座標為目標，交由 steerAroundEpicPit 繞經龍坑開口
          ai.tx = knownFoe.x;
          ai.ty = knownFoe.y;
        } else {
          var away = Math.atan2(h.y - knownFoe.y, h.x - knownFoe.x);
          var want;
          if (arch === "mage") want = clamp(aiRange * 0.96, 224, 245);
          else if (arch === "peach") want = clamp(aiRange * 0.96, 206, 226);
          else if (arch === "sheik") {
            want = (sheikMarkStacks(h, foe) < 3 && foe.hp / Math.max(1, foe.maxHp) >= 0.45 && h.cds.q <= 1.2) ? 155 : 78;
          } else {
            want = meleeLike ? (arch === "tank" ? 68 : 62) : clamp(aiRange * 0.90, 175, 228);
          }
          if (ai.state === "chase") want = Math.min(want, aiRange * 0.82);
          if (foeStealthed) want = Math.max(want, 175);
          var kiteMul = Math.max(0.2, diff.kiteChance || 0.55);
          var strafeAmt = (foeStealthed ? 85 : (meleeLike ? (h.atkCd > 0.08 ? 48 : 30) : 55)) * kiteMul;
          ai.tx = knownFoe.x + Math.cos(away) * want + Math.cos(away + Math.PI / 2) * ai.strafeDir * strafeAmt;
          ai.ty = knownFoe.y + Math.sin(away) * want + Math.sin(away + Math.PI / 2) * ai.strafeDir * strafeAmt;
          if (arch === "peach") {
            // 碧姬站位偏向輔助後排，避開無意義前壓吃第一波集火
            var frontAlly = null, frontAllyD = 1e9;
            G.heroes.forEach(function (al) {
              if (!al || al === h || !al.alive || al.team !== h.team || dist(h, al) > 460) return;
              var df = dist(al, knownFoe);
              if (df < dist(h, knownFoe) && df < frontAllyD) { frontAllyD = df; frontAlly = al; }
            });
            if (frontAlly) {
              ai.tx = frontAlly.x + Math.cos(away) * 95 + Math.cos(away + Math.PI / 2) * ai.strafeDir * 24;
              ai.ty = frontAlly.y + Math.sin(away) * 95 + Math.sin(away + Math.PI / 2) * ai.strafeDir * 24;
            }
          }
          var ec = toLaneCoord(ai.tx, ai.ty);
          var ep = lanePoint(ec.s, clamp(ec.d, -820, 820));
          ai.tx = ep.x; ai.ty = ep.y;
        }
        if (foeTower) {
          if (!execIntent && !allyMinionsUnderFoeTower && distXY(ai.tx, ai.ty, foeTower.x, foeTower.y) < structureRange(foeTower) + 24) {
            var fb0 = waveFallback();
            ai.tx = fb0.x; ai.ty = fb0.y;
          }
        }
      } else if (teamPlan.mode === "teamfight" && teamPlan.focusTarget && teamPlan.focusTarget.alive &&
                 hpRatio >= retreatAt + 0.05 && dist(h, teamPlan.focusTarget) <= 950) {
        ai.tx = teamPlan.focusX;
        ai.ty = teamPlan.focusY;
      } else if (preferTowerNow && foeTower && !structureInvulnerable(foeTower)) {
        var dp = lanePoint(toLaneCoord(foeTower.x, foeTower.y).s +
          ownSign * (foeTower.r + (meleeLike ? Math.min(48, aiRange * 0.72) : Math.max(120, aiRange * 0.88))), meleeLike ? 30 : 0);
        ai.tx = dp.x; ai.ty = dp.y;
      } else if (safeEnemyMinion) {
        var smc = toLaneCoord(safeEnemyMinion.x, safeEnemyMinion.y);
        var mDist = meleeLike ? Math.min(48, aiRange * 0.75) : (aiRange * 0.88);
        var sideOff = ai.strafeDir * (meleeLike ? 18 : 28);
        var smp = lanePoint(smc.s + ownSign * mDist, smc.d + sideOff);
        ai.tx = smp.x; ai.ty = smp.y;
      } else if (foeTower && foeTower.alive && !enemyPressure && hpRatio >= 0.45) {
        // v1.2 任務 5 微調：無敵兵與敵人時於動態塔間走廊來回巡邏遊走
        var pBounds = getLanePatrolBounds(h, foeTower);
        if (!ai.patrolDir) ai.patrolDir = 1;
        var mySNow = toLaneCoord(h.x, h.y).s;
        var targetPatrolS = ai.patrolDir > 0 ? pBounds.frontS : pBounds.backS;
        if (Math.abs(mySNow - targetPatrolS) <= 48) {
          ai.patrolDir = -ai.patrolDir;
          ai.strafeDir *= -1;
          targetPatrolS = ai.patrolDir > 0 ? pBounds.frontS : pBounds.backS;
        }
        var wp = lanePoint(targetPatrolS, ai.strafeDir * (meleeLike ? 32 : 46));
        ai.tx = wp.x; ai.ty = wp.y;
      } else if (myTower) {
        var gp = (hpRatio >= 0.52 && !enemyPressure)
          ? lanePoint(LANE.midS + pushSign * 140, ai.strafeDir * 28)
          : lanePoint(toLaneCoord(myTower.x, myTower.y).s +
              ownSign * (myTower.kind === "nexus" ? -140 : 120), 0);
        ai.tx = gp.x; ai.ty = gp.y;
      }
      ai.tx = clamp(ai.tx, 70, WORLD.w - 70);
      ai.ty = clamp(ai.ty, 80, WORLD.h - 80);
    }
    ai.strafeT -= rMin;
    if (ai.strafeT <= 0) {
      ai.strafeDir *= -1;
      ai.strafeT = (meleeLike ? 0.9 : 1.6) + aiRand() * (meleeLike ? 0.7 : 1.6);
    }

    // v1.2 任務 5 收尾：安全空檔預先蓄力（森喜鋼滿蓄、薩姆斯邊走邊蓄滿帶進戰鬥）
    if (ai.state === "push" && !towerRetreat && mpRatio > clearManaThresh && !kongLocked(h)) {
      if (arch === "kong" && !h.kongChargingQ && !h.kongChargedAtkReady && !h.kongWindup && !h.kongLaunch &&
          h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana &&
          getVisibleEnemiesNear(h.team, h.x, h.y, 420).length === 0) {
        if (kongStartCharge(h)) ai.kongReleaseAt = G.time + (h.kongMaxCharge || 1.4) + 0.05;
      } else if (arch === "samus" && !h.samusChargingQ && !h.samusBeam &&
          h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana &&
          getVisibleEnemiesNear(h.team, h.x, h.y, 220).length === 0 &&
          (getVisibleEnemiesNear(h.team, h.x, h.y, 620).length > 0 ||
           G.minions.some(function (m) { return m.alive && m.team === enemyTeam && dist(h, m) <= 520; }))) {
        if (samusStartCharge(h, h.facing)) ai.samusReleaseAt = G.time + (h.samusMaxCharge || 0.90) + 2.2;
      }
    }
    // 施放技能（依定位與難度 comboDelay 節奏；草叢/迷霧不可見時不主動施放）
    if ((ai.state === "push" || ai.state === "chase") && foe.alive && !foeStealthed) {
      var dP = dist(h, knownFoe);
      var err = function () { return (aiRand() * 2 - 1) * (diff.aimErr || 0.15); };
      var aimAtPlayer = function () {
        var a = Math.atan2(knownFoe.y - h.y, knownFoe.x - h.x) + err();
        var spread = foeStealthed ? 120 : 70;
        return { angle: a, x: knownFoe.x + (aiRand() * spread - spread / 2),
                 y: knownFoe.y + (aiRand() * spread - spread / 2) };
      };
      var towerDanger = foeTowerDanger;
      var foeHpPct = foe.hp / Math.max(1, foe.maxHp);
      var foeHardCc = isStunned(foe) || isSleeping(foe);
      if (!noHeroAggro && arch === "melee") {
        // 劍士：E 進場掛印記；有印記 Q(定身)→R→W→A；無印記 A→W→Q→R（控到/殘血/CD保底開 R）
        var hasSwordMark = G.time < (foe.swordMarkUntil || 0);
        if (dP > 130 && dP < 330 && hpRatio > 0.45 && !towerDanger &&
            h.cds.e <= 0 && h.mp >= skillDef(h, "e").mana)
          tryAiCast("e", aimAtPlayer());
        if (hasSwordMark) {
          if (dP < 150 && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana)
            tryAiCast("q", aimAtPlayer());
          else if (dP < 190 && h.cds.r <= 0 && h.mp >= skillDef(h, "r").mana &&
              (foeHardCc || G.time < (foe.slowUntil || 0) || h.cds.q > 0 || foeHpPct < 0.50))
            tryAiCast("r", aimAtPlayer());
          else if (dP < 145 && h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana)
            tryAiCast("w", aimAtPlayer());
        } else {
          if (dP < 145 && h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana)
            tryAiCast("w", aimAtPlayer());
          else if (dP < 150 && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana)
            tryAiCast("q", aimAtPlayer());
          else if (dP < 190 && h.cds.r <= 0 && h.mp >= skillDef(h, "r").mana &&
              (foeHardCc || (h.cds.q > 0 && h.cds.w > 0) || foeHpPct < 0.45))
            tryAiCast("r", aimAtPlayer());
        }
      } else if (!noHeroAggro && arch === "ranged") {
        // 遊俠：維持遠程拉打，積極開啟強化與輸出技走 A
        if (dP < 310 && h.cds.r <= 0 && h.mp >= skillDef(h, "r").mana && (foeHpPct < 0.85 || hpRatio > 0.40))
          tryAiCast("r", aimAtPlayer());
        else if (dP < 310 && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana)
          tryAiCast("q", aimAtPlayer());
        if (dP < 340 && h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana && aiRand() < 0.95)
          tryAiCast("w", aimAtPlayer());
        if (dP < 155 && h.cds.e <= 0 && h.mp >= skillDef(h, "e").mana && aiRand() < 0.85)
          tryAiCast("e", { angle: Math.atan2(h.y - knownFoe.y, h.x - knownFoe.x), x: h.x, y: h.y });
      } else if (!noHeroAggro && arch === "mage") {
        // 莉安格：遠距 Poke（R→W→Q），E 嚴格保留給近距 <= 240px 自保反制
        if (dP <= 415 && h.cds.r <= 0 && h.mp >= skillDef(h, "r").mana &&
            (foeHardCc || foeHpPct < 0.65 || (dP <= 350 && hpRatio > 0.50)))
          tryAiCast("r", aimAtPlayer());
        else if (dP <= 335 && h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana && aiRand() < 0.92)
          tryAiCast("w", aimAtPlayer());
        else if (dP <= 300 && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana && aiRand() < 0.92)
          tryAiCast("q", aimAtPlayer());
        if ((dP <= 240 || getVisibleEnemiesNear(h.team, h.x, h.y, 240).length > 0) &&
            h.cds.e <= 0 && h.mp >= skillDef(h, "e").mana)
          tryAiCast("e", { angle: h.facing, x: h.x, y: h.y });
      } else if (!noHeroAggro && arch === "assassin") {
        // 隱刃（類犽凝）：Q 疊旋風，E 進場→Q3/R→W 換血＋Q；殘血/少打多主動 E2 拉回
        var yq3Ready = (h.yoneQStacks || 0) >= 2 && G.time < (h.yoneQStackUntil || 0);
        if (h.yoneE && (hpRatio < 0.38 || !foe.alive || towerDanger ||
            nearEnemies520.length >= alliesNearMeCount + 2 ||
            (h.cds.q > 0 && h.cds.w > 1.5 && hpRatio < 0.58)))
          tryAiCast("e", { angle: h.facing, x: h.x, y: h.y });
        else if (!h.yoneE && dP > 105 && dP <= 315 && hpRatio > 0.45 && !towerDanger &&
                 h.cds.e <= 0 && h.mp >= skillDef(h, "e").mana &&
                 (yq3Ready || h.cds.r <= 0 || foeHpPct < 0.65 || dP <= 240))
          tryAiCast("e", aimAtPlayer());
        else if (yq3Ready && dP <= 260 && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana)
          tryAiCast("q", aimAtPlayer());
        else if (dP <= 400 && h.cds.r <= 0 && h.mp >= skillDef(h, "r").mana &&
                 (foeHardCc || h.yoneE || foeHpPct < 0.62 || dP < 260))
          tryAiCast("r", aimAtPlayer());
        if (dP <= 175 && h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana)
          tryAiCast("w", aimAtPlayer());
        if (dP <= (yq3Ready ? 260 : 185) && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana)
          tryAiCast("q", aimAtPlayer());
      } else if (!noHeroAggro && arch === "kong") {
        // 森喜鋼：持有強化普攻時優先 W 貼臉或 E 暈接 A（避免技能連按浪費被動）；無強化時正常進場／支援 R
        if (h.kongChargedAtkReady) {
          if (dP > 110 && dP <= 285 && !towerDanger && h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana)
            tryAiCast("w", aimAtPlayer());
          else if (dP <= 126 && h.atkCd > 0.12 && h.cds.e <= 0 && h.mp >= skillDef(h, "e").mana)
            tryAiCast("e", aimAtPlayer());
        } else {
          if (dP >= 350 && dP <= 1550 && hpRatio > 0.55 && !towerDanger &&
              h.cds.r <= 0 && h.mp >= skillDef(h, "r").mana && aiRand() < 0.5)
            tryAiCast("r", aimAtPlayer());
          else if (dP <= 126 && h.cds.e <= 0 && h.mp >= skillDef(h, "e").mana && aiRand() < 0.9)
            tryAiCast("e", aimAtPlayer());
          if (dP > 140 && dP < 295 && hpRatio > 0.45 && !towerDanger &&
              !h.kongChargingQ && h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana && aiRand() < 0.8)
            tryAiCast("w", aimAtPlayer());
          if (!h.kongChargingQ && !h.kongWindup && !h.kongLaunch &&
              dP > 160 && dP < 260 && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana) {
            if (kongStartCharge(h)) ai.kongReleaseAt = G.time + 0.55;
          }
        }
      } else if (!noHeroAggro && arch === "peach") {
        // 碧姬：Q 優先奶殘血隊友(<75%)或自己，再丟敵消耗；E 給受傷/前排；R 留團戰或反開
        var healAlly = null, healAllyRatio = 0.75;
        G.heroes.forEach(function (al) {
          if (!al || al === h || !al.alive || al.team !== h.team || dist(h, al) > 410) return;
          var ar = al.hp / Math.max(1, al.maxHp);
          if (ar < healAllyRatio) { healAllyRatio = ar; healAlly = al; }
        });
        var peachETrigger = hpRatio < 0.78 && dP <= 360 || (G.time - (h.lastHeroDamagedAt || -99)) < 1.8 || dP <= 210 ||
          G.heroes.some(function (al) {
            return al && al !== h && al.alive && al.team === h.team && dist(h, al) <= 190 &&
              ((G.time - (al.lastHeroDamagedAt || -99)) < 1.8 || (al.hp / Math.max(1, al.maxHp) < 0.78 && dP <= 360));
          });
        var enemiesInPeachR = getVisibleEnemiesNear(h.team, h.x, h.y, 260).length;
        var allyUrgentHeal = G.heroes.some(function (al) {
          return al && al.alive && al.team === h.team && dist(h, al) <= 240 && al.hp / Math.max(1, al.maxHp) < 0.55;
        });
        var allyDived = G.heroes.some(function (al) {
          return al && al !== h && al.alive && al.team === h.team && dist(h, al) <= 240 && al.hp / Math.max(1, al.maxHp) < 0.72 && dP <= 260;
        });
        if (dP <= 255 && h.cds.r <= 0 && h.mp >= skillDef(h, "r").mana &&
            (enemiesInPeachR >= 2 || allyDived || (allyUrgentHeal && enemiesInPeachR >= 1)))
          tryAiCast("r", aimAtPlayer());
        else if (dP <= 155 && h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana)
          tryAiCast("w", aimAtPlayer());
        if (peachETrigger && h.cds.e <= 0 && h.mp >= skillDef(h, "e").mana)
          tryAiCast("e", { angle: h.facing, x: h.x, y: h.y });
        if (healAlly && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana) {
          tryAiCast("q", { angle: Math.atan2(healAlly.y - h.y, healAlly.x - h.x), x: healAlly.x, y: healAlly.y });
        } else if (dP <= 400 && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana && aiRand() < 0.90)
          tryAiCast("q", aimAtPlayer());
        else if (h.cds.q <= 0 && mpRatio > clearManaThresh && h.mp >= Math.max(skillDef(h, "q").mana, 120)) {
          var healTarget = null, healScore = 1e9;
          G.minions.forEach(function (m) {
            if (!m.alive || m.team !== h.team || dist(h, m) > 380) return;
            var mr = m.hp / Math.max(1, m.maxHp);
            if (m.type === "siege" ? mr >= 0.75 : mr >= 0.45) return;
            var score = mr - (m.type === "siege" ? 0.5 : 0);
            if (score < healScore) { healScore = score; healTarget = m; }
          });
          if (healTarget)
            tryAiCast("q", { angle: Math.atan2(healTarget.y - h.y, healTarget.x - h.x), x: healTarget.x, y: healTarget.y });
        }
      } else if (!noHeroAggro && arch === "samus") {
        // v1.2 任務 8 薩姆斯：解放 R（<=420 含近身反打）、貼臉 <=220 禁蓄 Q 優先 E/W 拉開
        var samusEnemiesInR = getVisibleEnemiesNear(h.team, h.x, h.y, 420).length;
        var samusRCond = (samusEnemiesInR >= 2) || (foeHpPct < 0.65) ||
          ((h.cds.q > 0 || h.cds.e > 0) && hpRatio > 0.30);
        if (!h.samusBeam && dP <= 420 && h.cds.r <= 0 && h.mp >= skillDef(h, "r").mana && samusRCond) {
          if (!h.samusChargingQ) {
            tryAiCast("r", aimAtPlayer());
          } else if (((h.samusChargeTime || 0) / (h.samusMaxCharge || 0.90)) < 0.85 && samusEnemiesInR >= 2) {
            interruptSamusCharge(h);
            tryAiCast("r", aimAtPlayer());
          }
        }
        if (!h.samusChargingQ && !h.samusBeam) {
          if (dP <= 400 && h.cds.e <= 0 && h.mp >= skillDef(h, "e").mana)
            tryAiCast("e", aimAtPlayer());
          if (dP <= 220 && (hpRatio < 0.72 || dP <= 165) && h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana)
            tryAiCast("w", { angle: Math.atan2(h.y - knownFoe.y, h.x - knownFoe.x), x: h.x, y: h.y });
          if (!h.samusChargingQ && !h.samusBeam && dP > 220 && dP <= 430 && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana) {
            if (samusStartCharge(h, aimAtPlayer().angle)) {
              ai.samusReleaseAt = G.time + (h.samusMaxCharge || 0.90) + 1.6;
            }
          }
        }
      } else if (!noHeroAggro && arch === "fox") {
        // 火狐：高頻 Q 穿插普攻、W 逃生/收頭、E 換血護盾、R 可開戰或清兵
        if (dP <= 165 && hpRatio < 0.55 && h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana)
          tryAiCast("w", { angle: Math.atan2(h.y - knownFoe.y, h.x - knownFoe.x), x: h.x, y: h.y });
        else if (dP >= 110 && dP <= 185 && foeHpPct < 0.35 && hpRatio > 0.45 && !towerDanger &&
                 h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana)
          tryAiCast("w", aimAtPlayer());
        else if (dP <= 270 && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana)
          tryAiCast("q", { angle: h.facing, x: h.x, y: h.y });
        if (dP <= 265 && h.cds.e <= 0 && h.mp >= skillDef(h, "e").mana)
          tryAiCast("e", { angle: h.facing, x: h.x, y: h.y });
        if (dP <= 450 && h.cds.r <= 0 && h.mp >= skillDef(h, "r").mana &&
            (foeHpPct < 0.78 || getVisibleEnemiesNear(h.team, h.x, h.y, 460).length >= 2 || h.cds.q > 0))
          tryAiCast("r", aimAtPlayer());
      } else if (!noHeroAggro && arch === "sheik") {
        // 希克：先 E 減防＋Q 疊印記，滿 3 層或殘血(<45%)再交 W/R 爆發
        var sheikStacks = sheikMarkStacks(h, foe);
        var sheikBurst = sheikStacks >= 3 || foeHpPct < 0.45;
        if (dP <= 355 && h.cds.e <= 0 && h.mp >= skillDef(h, "e").mana)
          tryAiCast("e", aimAtPlayer());
        if (dP <= 335 && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana)
          tryAiCast("q", aimAtPlayer());
        if (dP <= 290 && sheikBurst && h.cds.r <= 0 && h.mp >= skillDef(h, "r").mana)
          tryAiCast("r", aimAtPlayer());
        else if (dP > 95 && dP <= 325 && sheikBurst && !towerDanger && h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana)
          tryAiCast("w", aimAtPlayer());
      } else if (!noHeroAggro && arch === "tank") {
        // 布里克：Q 勾中後 E→R 接控鏈；W 只用於追擊或逃跑；平時不空放 R（除非多人貼臉）
        var brickEnemiesClose = getVisibleEnemiesNear(h.team, h.x, h.y, 175).length;
        if (dP <= 135 && h.cds.e <= 0 && h.mp >= skillDef(h, "e").mana)
          tryAiCast("e", aimAtPlayer());
        else if (dP <= 168 && h.cds.r <= 0 && h.mp >= skillDef(h, "r").mana &&
            (foeHardCc || brickEnemiesClose >= 2 || foeHpPct < 0.45 || (h.cds.e > 0 && dP <= 145)))
          tryAiCast("r", aimAtPlayer());
        else if (dP >= 90 && dP <= 310 && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana) {
          var hAng = Math.atan2(knownFoe.y - h.y, knownFoe.x - h.x);
          var hCos = Math.cos(hAng), hSin = Math.sin(hAng);
          var hookBlocked = G.minions.some(function (m) {
            if (!m.alive || m.team === h.team) return false;
            var mdx = m.x - h.x, mdy = m.y - h.y;
            var mProj = mdx * hCos + mdy * hSin;
            var mPerp = Math.abs(-mdx * hSin + mdy * hCos);
            return mProj > 10 && mProj < dP - 10 && mPerp < 28 + (m.r || 12);
          });
          if (!hookBlocked) tryAiCast("q", aimAtPlayer());
        }
        if ((ai.state === "chase" || (dP > 155 && dP <= 380)) && h.cds.w <= 0 && h.mp >= skillDef(h, "w").mana)
          tryAiCast("w", { angle: h.facing, x: h.x, y: h.y });
      }
      // v1.1-g / v1.2 任務 5 收尾：清兵技能（僅火狐允許 R 清 >=3 兵或攻城車；希克僅用 Q 疊層清兵）
      var waveNear = G.minions.filter(function (m) {
        return m.alive && m.team === enemyTeam && dist(h, m) < 380;
      });
      var hasSiegeInWave = waveNear.some(function (m) { return m.type === "siege"; });
      var yoneNeedQStack = (arch === "assassin" && ((h.yoneQStacks || 0) < 2 || G.time >= (h.yoneQStackUntil || 0)));
      if (arch === "fox" && ai.state === "push" && !towerRetreat && mpRatio > 0.35 &&
          h.cds.r <= 0 && h.mp >= skillDef(h, "r").mana &&
          (waveNear.length >= 3 || (hasSiegeInWave && waveNear.length >= 1)) &&
          nearEnemies520.length <= 1) {
        var rcx = 0, rcy = 0;
        waveNear.forEach(function (m) { rcx += m.x; rcy += m.y; });
        rcx /= waveNear.length; rcy /= waveNear.length;
        tryAiCast("r", { angle: Math.atan2(rcy - h.y, rcx - h.x), x: rcx, y: rcy });
      }
      if (ai.state === "push" && !towerRetreat && mpRatio > clearManaThresh &&
          (waveNear.length >= 2 || (waveNear.length >= 1 && (enemyMinionsNearMyTower || yoneNeedQStack)))) {
        var cx = 0, cy = 0;
        waveNear.forEach(function (m) { cx += m.x; cy += m.y; });
        cx /= waveNear.length; cy /= waveNear.length;
        var waveAim = { angle: Math.atan2(cy - h.y, cx - h.x), x: cx, y: cy };
        if ((dP > 240 || enemyMinionsNearMyTower || yoneNeedQStack) && h.cds.q <= 0 && h.mp >= skillDef(h, "q").mana &&
            (arch !== "samus" || getVisibleEnemiesNear(h.team, h.x, h.y, 220).length === 0) &&
            (!meleeLike || arch === "assassin" || arch === "sheik" || waveNear.some(function (m) { return dist(h, m) < (skillDef(h, "q").aimRadius || 190); }))) {
          if (tryAiCast("q", waveAim) && arch === "samus") ai.samusReleaseAt = G.time + (h.samusMaxCharge || 0.90) + 0.15;
        } else if ((arch === "ranged" || arch === "mage" || arch === "melee" || arch === "peach" || arch === "samus") &&
            waveNear.length >= 2 && (dP > 220 || enemyMinionsNearMyTower) &&
            h.cds.w <= 0 && h.mp >= Math.max(skillDef(h, "w").mana, h.maxMp * 0.28) &&
            (!meleeLike || waveNear.some(function (m) { return dist(h, m) < (skillDef(h, "w").aimRadius || 165); }))) {
          tryAiCast("w", waveAim);
        } else if ((arch === "kong" || arch === "fox" || arch === "melee" || arch === "samus") &&
            (waveNear.length >= 3 || (enemyMinionsNearMyTower && waveNear.length >= 2)) &&
            dP > 320 && h.cds.e <= 0 && h.mp >= Math.max(skillDef(h, "e").mana, h.maxMp * 0.35)) {
          tryAiCast("e", waveAim);
        }
      }
      if (arch === "fox" && h.cds.q <= 0 && h.mp >= skillDef(h,'q').mana &&
          foeTower && !structureInvulnerable(foeTower) &&
          dist(h, foeTower) - foeTower.r <= heroStats(h).range + 20 &&
          G.minions.some(function (m) {
            return m.alive && m.team === h.team &&
              dist(m, foeTower) <= structureRange(foeTower) + 30;
          }))
        tryAiCast("q", { angle: h.facing, x: h.x, y: h.y });
      // 敵方範圍警示技閃避（依難度 dodgeChance 與 dashDodge 控制）
      var warnThreat = findEnemyWarningThreat(h);
      if (warnThreat && G.time >= (ai.dodgeCheckAt || 0)) {
        ai.dodgeCheckAt = G.time + 0.85;
        if (aiRand() < (diff.dodgeChance || 0)) {
          var awayWarn = Math.atan2(h.y - warnThreat.y, h.x - warnThreat.x);
          var escKey = (arch === "kong" || arch === "samus" || arch === "fox" || arch === "sheik" || arch === "tank") ? "w" : "e";
          if (arch === "assassin" && h.yoneE) {
            tryAiCast("e", { angle: awayWarn, x: h.x, y: h.y });
          } else if (arch !== "mage" && diff.dashDodge && h.cds[escKey] <= 0 && h.mp >= skillDef(h, escKey).mana) {
            tryAiCast(escKey, { angle: awayWarn, x: h.x, y: h.y });
          } else {
            ai.tx = clamp(warnThreat.x + Math.cos(awayWarn) * (warnThreat.r + 65), 120, WORLD.w - 120);
            ai.ty = clamp(warnThreat.y + Math.sin(awayWarn) * (warnThreat.r + 65), 90, WORLD.h - 90);
            ai.moveGoalX = ai.tx; ai.moveGoalY = ai.ty;
          }
        }
      }
    }
    // v1.2 任務 5 微調：塔外待機／巡邏時可用長手非大招技能（Q/W/E）安全清兵或消耗塔下龜縮敵英雄
    if (ai.state === "push" && !towerRetreat && mpRatio > clearManaThresh &&
        (!foeTower || !foeTower.alive || allyMinionsUnderFoeTower || dist(h, foeTower) >= structureRange(foeTower) + 18)) {
      var safeClearKeys = ["q", "w", "e"];
      var pokeSafeTarget = (foe && foe.alive && !foeStealthed && isUnitUnderEmptyEnemyTower(h.team, knownFoe)) ? knownFoe : null;
      for (var sck = 0; sck < safeClearKeys.length; sck++) {
        var sKey = safeClearKeys[sck];
        var sReach = getSkillSafeClearRange(h, sKey);
        if (sReach <= 0 || h.cds[sKey] > 0 || h.mp < skillDef(h, sKey).mana) continue;
        var towerMinion = null, tmDist = 1e9;
        for (var tmi = 0; tmi < G.minions.length; tmi++) {
          var mm = G.minions[tmi];
          if (!mm.alive || mm.team !== enemyTeam) continue;
          var md2 = dist(h, mm);
          if (md2 <= sReach - 12 && md2 < tmDist) { tmDist = md2; towerMinion = mm; }
        }
        var castTarget = towerMinion || (pokeSafeTarget && dist(h, pokeSafeTarget) <= sReach - 12 ? pokeSafeTarget : null);
        if (castTarget && (sKey !== "q" || arch !== "samus" || getVisibleEnemiesNear(h.team, h.x, h.y, 220).length === 0)) {
          if (tryAiCast(sKey, { angle: Math.atan2(castTarget.y - h.y, castTarget.x - h.x), x: castTarget.x, y: castTarget.y })) {
            if (sKey === "q" && arch === "samus") ai.samusReleaseAt = G.time + (h.samusMaxCharge || 0.90) + 0.15;
            break;
          }
        }
      }
    }
  }

  /* 任務二十六碧姬 AI 撿桃 */
  if (arch === "peach" && ai.state === "push" && hpRatio < 0.85 && G.pickups) {
    var bestPeach = null, bestPeachD = 280;
    G.pickups.forEach(function (pk) {
      if (!pk.alive || pk.team !== h.team) return;
      var pd = dist(h, pk);
      if (pd > bestPeachD) return;
      if (distXY(pk.x, pk.y, enemyFountain.x, enemyFountain.y) < FOUNTAIN_BAN_R) return;
      var inTowerDanger = G.structures.some(function (st) {
        return st.alive && st.team !== h.team &&
          distXY(pk.x, pk.y, st.x, st.y) <= structureRange(st) + 10;
      });
      if (inTowerDanger) return;
      bestPeachD = pd; bestPeach = pk;
    });
    if (bestPeach) { ai.tx = bestPeach.x; ai.ty = bestPeach.y; }
  }
  if (G.time < ai.unstuckUntil && !towerRetreat) {
    var pitUnstuck = null;
    if (typeof EPIC_PITS !== "undefined" && EPIC_PITS) {
      for (var upi = 0; upi < EPIC_PITS.length; upi++) {
        var pp = EPIC_PITS[upi];
        if (distXY(h.x, h.y, pp.x, pp.y) < pp.wallArcR + pp.wallThickR + 55) { pitUnstuck = pp; break; }
      }
    }
    if (pitUnstuck) {
      var uMouth = getEpicPitMouthPoint(pitUnstuck, 68);
      if (distXY(h.x, h.y, pitUnstuck.x, pitUnstuck.y) < pitUnstuck.wallArcR + 10) {
        if (segmentHitsPitWall(h.x, h.y, uMouth.x, uMouth.y, pitUnstuck, h.r || 24)) {
          ai.tx = clamp(pitUnstuck.x + Math.cos(pitUnstuck.mouthAngle) * 58, 70, WORLD.w - 70);
          ai.ty = clamp(pitUnstuck.y + Math.sin(pitUnstuck.mouthAngle) * 58, 80, WORLD.h - 80);
        } else {
          ai.tx = uMouth.x; ai.ty = uMouth.y;
        }
      } else {
        var uOutAng = Math.atan2(h.y - pitUnstuck.y, h.x - pitUnstuck.x);
        var uSideSign = angDiff(pitUnstuck.mouthAngle, uOutAng) >= 0 ? 1 : -1;
        var uStepAng = uOutAng + uSideSign * 0.65;
        var uStepR = pitUnstuck.wallArcR + pitUnstuck.wallThickR + 75;
        ai.tx = clamp(pitUnstuck.x + Math.cos(uStepAng) * uStepR, 70, WORLD.w - 70);
        ai.ty = clamp(pitUnstuck.y + Math.sin(uStepAng) * uStepR, 80, WORLD.h - 80);
      }
    } else if (ai.state === "jungle" && ai.jungleTarget && ai.jungleTarget.alive) {
      var ujt = ai.jungleTarget;
      if (ujt.isEpic) {
        var uGoal = steerAroundEpicPit(h, ujt.homeX, ujt.homeY);
        ai.tx = uGoal.x;
        ai.ty = uGoal.y;
      } else {
        ai.tx = clamp(ujt.homeX + ai.strafeDir * 42, 70, WORLD.w - 70);
        ai.ty = clamp(ujt.homeY + ai.unstuckDirY * 32, 80, WORLD.h - 80);
      }
    } else {
      var hc = toLaneCoord(h.x, h.y);
      var up = lanePoint(hc.s + pushSign * 120, ai.unstuckDirY * 115);
      ai.tx = clamp(up.x, 120, WORLD.w - 120);
      ai.ty = clamp(up.y, 140, WORLD.h - 140);
    }
  }
  var clampedToEdge = false;
  var tc0 = toLaneCoord(ai.tx, ai.ty);
  if (!towerRetreat && (ai.state === "push" || ai.state === "chase") && foe.alive && !execIntent &&
      foeTower &&
      (tc0.s - toLaneCoord(foeTower.x, foeTower.y).s) * ownSign < 0 &&
      !G.minions.some(function (m) {
        return m.alive && m.team === h.team && dist(m, foeTower) <= structureRange(foeTower) + 30;
      })) {
    clampedToEdge = true;
  }
  if (!towerRetreat && threat &&
      threat.inRange && !threat.hasMinionTank && !execIntent) {
    var limitSB = toLaneCoord(threat.tower.x, threat.tower.y).s + ownSign * (threat.range + 24);
    if (clampSafeS(tc0.s, limitSB, ownSign) !== tc0.s) clampedToEdge = true;
  }
  if ((clampedToEdge && (ai.state === "push" || ai.state === "chase")) ||
      (G.time < ai.edgeRetreatUntil && ai.state === "push" && !towerRetreat)) {
    var fb = waveFallback();
    ai.tx = fb.x; ai.ty = fb.y;
  }
  // 最高優先：被敵方建築鎖定或無兵在塔圈內且非強殺 → 立即退至射程外 +72px 安全線
  if (towerRetreat) {
    var limitSA = toLaneCoord(threat.tower.x, threat.tower.y).s + ownSign * (threat.range + 72);
    var rp = lanePoint(clampSafeS(toLaneCoord(ai.tx, ai.ty).s, limitSA, ownSign), 0);
    ai.tx = rp.x; ai.ty = rp.y;
  }
  /* 任務十二泉水絕對禁區夾制（最高優先，覆寫以上所有目標） */
  var efS = h.team === "blue" ? LANE.len : 0;
  var banLimitS = efS + ownSign * FOUNTAIN_BAN_R;
  var tcB = toLaneCoord(ai.tx, ai.ty);
  var bpB = lanePoint(clampSafeS(tcB.s, banLimitS, ownSign), tcB.d);
  ai.tx = bpB.x; ai.ty = bpB.y;
  var banD = distXY(ai.tx, ai.ty, enemyFountain.x, enemyFountain.y);
  if (banD < FOUNTAIN_BAN_R) {
    if (banD > 0.01) {
      ai.tx = enemyFountain.x + (ai.tx - enemyFountain.x) / banD * FOUNTAIN_BAN_R;
      ai.ty = enemyFountain.y + (ai.ty - enemyFountain.y) / banD * FOUNTAIN_BAN_R;
    } else {
      var bpC = lanePoint(banLimitS, 0);
      ai.tx = bpC.x; ai.ty = bpC.y;
    }
  }
  if (distXY(h.x, h.y, enemyFountain.x, enemyFountain.y) < FOUNTAIN_BAN_R) {
    var bpD = lanePoint(efS + ownSign * (FOUNTAIN_BAN_R + 120), 0);
    ai.tx = bpD.x; ai.ty = bpD.y;
  }

  if (G.time < (ai.dodgeMoveUntil || 0) && !towerRetreat && ai.state !== "retreat" && ai.state !== "heal") {
    ai.tx = ai.dodgeTx;
    ai.ty = ai.dodgeTy;
  }
  // v1.2 任務 5 補強：全狀態（含 retreat / heal / chase / push / jungle / towerRetreat）全面套用龍坑繞口導航
  var routed = steerAroundEpicPit(h, ai.tx, ai.ty);
  ai.tx = routed.x;
  ai.ty = routed.y;

  // 任務四十六防抖：目標點死區 (28px) + 移動施密特觸發遲滯 (38px 開動 / 18px 停步)
  if (towerRetreat || ai.state === "retreat" || ai.state === "heal" ||
      !isFinite(ai.moveGoalX) || distXY(ai.tx, ai.ty, ai.moveGoalX, ai.moveGoalY) > 28) {
    ai.moveGoalX = ai.tx; ai.moveGoalY = ai.ty;
  }
  var speed = heroStats(h).speed * (G.time < h.slowUntil ? 1 - h.slowFactor : 1);
  var goalD = distXY(h.x, h.y, ai.moveGoalX, ai.moveGoalY);
  if (towerRetreat || ai.state === "retreat") {
    ai.isMovingToGoal = goalD > 16;
  } else {
    if (goalD > 38) ai.isMovingToGoal = true;
    else if (goalD < 18) ai.isMovingToGoal = false;
  }
  if (kongLocked(h) || !ai.isMovingToGoal || G.time < (h.attackLockUntil || 0)) h.moving = false;
  else moveToward(h, ai.moveGoalX, ai.moveGoalY, dt, speed);

  // 普攻（含入門/標準難度偶發停頓不完美拉打）
  if ((ai.state === "push" || ai.state === "chase" || ai.state === "jungle") && h.atkCd <= 0) {
    if (G.time < (ai.aaPauseUntil || 0)) return;
    if ((diff.aaHesitate || 0) > 0 && aiRand() < diff.aaHesitate) {
      ai.aaPauseUntil = G.time + 0.18 + aiRand() * 0.16;
      return;
    }
    var s = heroStats(h);
    var target = null;
    if (ai.state === "jungle" && ai.jungleTarget && ai.jungleTarget.alive &&
        dist(h, ai.jungleTarget) - ai.jungleTarget.r <= s.range) {
      target = ai.jungleTarget;
    } else if (ai.state === "push" || ai.state === "chase") {
      var tankingTower = !!(foeTower && !structureInvulnerable(foeTower) &&
        dist(h, foeTower) - foeTower.r <= s.range &&
        G.minions.some(function (m) {
          return m.alive && m.team === h.team && dist(m, foeTower) <= structureRange(foeTower) + 30;
        }));
      if (tankingTower && (!foe.alive || (ai.state !== "chase" && foe.hp / foe.maxHp > 0.55))) {
        target = foeTower;
      }
      var bd = 1e9;
      if (!target) G.minions.forEach(function (m) {
        if (!m.alive || m.team === h.team) return;
        var d = dist(h, m) - m.r;
        if (d > s.range) return;
        var score = d - (m.hp <= basicDamageOf(h) ? 500 : 0);
        if (score < bd) { bd = score; target = m; }
      });
      if (!noHeroAggro && !foeStealthed && foe.alive && dist(h, foe) - foe.r <= s.range &&
          (ai.state === "chase" || hasTowerDiveAdvantage || foe.hp / foe.maxHp < 0.6 || (!target && !tankingTower) || aiRand() < 0.4))
        target = foe;
      if (!target && tankingTower) target = foeTower;
    }
    if (target) basicAttack(h, Math.atan2(target.y - h.y, target.x - h.x));
  }
}

