#!/usr/bin/env python3
"""FFDL II Insider: read-only collection, deterministic articles, persistent deduplication."""
import argparse
import hashlib
import json
import math
import re
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

UTC = timezone.utc
ESPN = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/{season}/segments/0/leagues/25556?view=mMatchup&view=mMatchupScore&view=mTeam&view=mSettings&view=mRoster"
SHEET = "FFDL II live Google Sheets feed (ESPN-synced)"
ESPN_SOURCE = "ESPN league 25556"
BAD = {"OUT", "INJURY_RESERVE", "DOUBTFUL", "QUESTIONABLE", "SUSPENSION", "SUSPENDED", "PHYSICALLY_UNABLE_TO_PERFORM", "PUP", "NON_FOOTBALL_INJURY", "NON_FOOTBALL_ILLNESS"}
GOOD = {"ACTIVE", "HEALTHY"}
KNOWN = BAD | GOOD | {"DAY_TO_DAY", "PROBABLE"}
TRADE = {"TRADE", "APPROVED TRADE", "COMPLETED TRADE", "PROCESSED TRADE", "TRADED"}
SIGN = {"RFA SIGNING", "UFA SIGNING", "ROOKIE SIGNING", "FRANCHISE TAG", "APPROVED RFA SIGNING", "APPROVED UFA SIGNING", "APPROVED ROOKIE SIGNING", "APPROVED FRANCHISE TAG"}
PLACEHOLDERS = {"", "-", "—", "TBD", "NONE", "N/A"}

def digest(*parts):
    return hashlib.sha256(json.dumps(parts, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:20]

def ident(x):
    if isinstance(x, bool) or x is None: raise ValueError("Missing numeric ID")
    n = int(x)
    if float(x) != n or n <= 0: raise ValueError("Invalid numeric ID")
    return str(n)

def number(x):
    if isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x):
        raise ValueError("Invalid score")
    return x

def stamp(x):
    d = datetime.fromisoformat(str(x).replace("Z", "+00:00"))
    if d.tzinfo is None: d = d.replace(tzinfo=ZoneInfo("America/New_York"))
    return d.astimezone(UTC)

def item_text(x):
    return str(x or "").strip()

def injury_status(x):
    return {"O":"OUT","IR":"INJURY_RESERVE","Q":"QUESTIONABLE","D":"DOUBTFUL"}.get(item_text(x).upper(),item_text(x).upper())

def label(x):
    return x.replace("_", " ").lower()

def iso(d):
    return d.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")

def read(path, default):
    if not path.exists(): return default
    return json.loads(path.read_text(encoding="utf-8"))

def write(path, val):
    encoded = json.dumps(val, ensure_ascii=False, indent=2) + "\n"
    if path.exists() and path.read_text(encoding="utf-8") == encoded: return
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(encoded, encoding="utf-8")
    tmp.replace(path)

def fetch(url):
    with urlopen(Request(url, headers={"User-Agent":"FFDL-II-Insider/15.1", "Accept":"application/json"}), timeout=35) as response:
        data = response.read(12_000_001)
        if len(data)>12_000_000: raise ValueError("Response too large")
        return json.loads(data)

class News:
    def __init__(self, archive, state, now, season, config):
        if archive.get("schema")!=1 or not isinstance(archive.get("articles"),list): raise ValueError("Invalid generated archive")
        if state.get("schema")!=1: raise ValueError("Invalid newsroom state")
        self.archive, self.state, self.now, self.season, self.config = archive, state, now, season, config
        self.articles = {a["id"]:a for a in archive["articles"]}
        self.added=0
        # A file may be retained across years: don't compare different seasons.
        if state.get("season")!=season:
            state.clear(); state.update({"schema":1,"season":season})

    def publish(self, key, category, title, summary, body, source, breaking=False, kind="Report", revise=False):
        uid = "auto-"+str(self.season)+"-"+digest(key)
        a = {"id":uid,"category":category,"title":title,"summary":summary,"body":body,
             "publishedAt":iso(self.now),"author":"Dynasty Elite Insider","source":source,
             "kind":kind,"status":"published","breaking":breaking}
        old=self.articles.get(uid)
        if old:
            if revise:
                a["publishedAt"]=old["publishedAt"]
                self.articles[uid]=a
            return
        self.articles[uid]=a; self.added+=1

    def injuries(self, roster, source, revision):
        # Track every designation, but publish only significant deterioration.
        # One article per Eastern calendar day, revised in place; no historical backfill.
        track=self.state.setdefault("injuries",{})
        previous=track.get("players",{}) if track.get("source")==source else {}
        day=self.now.astimezone(ZoneInfo("America/New_York")).date().isoformat()
        digest_state=self.state.get("injuryDigest",{})
        changes=digest_state.get("changes",{}) if digest_state.get("day")==day else {}
        serious={"OUT","INJURY_RESERVE","SUSPENSION","SUSPENDED","PHYSICALLY_UNABLE_TO_PERFORM","PUP","NON_FOOTBALL_INJURY","NON_FOOTBALL_ILLNESS"}
        severity={**{k:0 for k in GOOD|{"PROBABLE","DAY_TO_DAY"}}, "QUESTIONABLE":1,"DOUBTFUL":2,**{k:3 for k in serious}}
        severity["INJURY_RESERVE"]=4
        changed=False
        for pid, rec in roster.items():
            old=previous.get(pid)
            current=injury_status(rec["status"])
            before=injury_status(old["status"]) if old else ""
            if not old or current not in severity or before not in severity: continue
            if severity[current]<=severity[before] or current=="QUESTIONABLE": continue
            reasons=[]
            if source==ESPN_SOURCE:
                same_week=rec.get("week") is not None and rec.get("week")==old.get("week")
                if rec.get("starter") or (same_week and old.get("starter")):
                    reasons.append("listed in the current or earlier same-week starting lineup")
                threshold=18 if rec.get("position")=="QB" else 12
                projections=[v for v in [rec.get("projection"),old.get("projection") if same_week else None] if isinstance(v,(int,float)) and math.isfinite(v)]
                if projections and max(projections)>=threshold:
                    reasons.append(f"ESPN weekly projection reached {max(projections):.1f} points")
            elif current in {"OUT","INJURY_RESERVE"} and rec.get("highSalary"):
                reasons.append("among the franchise's five highest-paid contracts (salary proxy; lineup and projection unavailable)")
            if not reasons: continue
            changes[pid]={"player":rec["name"],"team":rec["team"],"before":before,"after":current,"reasons":reasons,"source":source}
            changed=True
        track.update({"source":source,"players":roster})
        if not changed:return
        self.state["injuryDigest"]={"day":day,"changes":changes}
        items=sorted(changes.values(),key=lambda x:(-severity.get(x["after"],0),x["player"].casefold()))
        first=items[0]; count=len(items)
        title=(f"{first['player']}: {label(first['after'])}" if count==1 else f"Injury report: {first['player']} and {count-1} other notable update"+("s" if count>2 else ""))
        body=[f"{x['team']} — {x['player']}: {label(x['before'])} to {label(x['after'])}. Coverage basis: {'; '.join(x['reasons'])}." for x in items]
        body.append("Only significant worsening designations are included. Status is not a diagnosis or a return timetable. Check ESPN before setting lineups.")
        self.publish(["injury-digest",day],"Injuries",title,
            f"{count} significant status change"+("s" if count!=1 else "")+" reported today across FFDL II.",
            body,"; ".join(sorted({x["source"] for x in items})),
            breaking=any(x["after"] in {"OUT","INJURY_RESERVE"} for x in items),kind="Daily injury report",revise=True)

    def standings(self,data,teams):
        # Sheet has actual cumulative records, but no confirmed matchup pairings.
        records={}
        try:
            for r in data["teams"]:
                tid=ident(r[0]); w,l,t=(number(v) for v in r[2:5]); pf=number(r[5])
                if any(v<0 or int(v)!=v for v in (w,l,t)) or pf<0: return
                records[tid]={"name":teams[tid],"w":int(w),"l":int(l),"t":int(t),"pf":pf}
        except (KeyError,TypeError,ValueError,IndexError): return
        if len(records)!=12 or sum(r["w"] for r in records.values())!=sum(r["l"] for r in records.values()) or sum(r["t"] for r in records.values())%2: return
        previous=self.state.get("standings",{})
        if previous and any(tid not in previous or any(r[k]<previous[tid][k] for k in ("w","l","t")) for tid,r in records.items()):return
        key=sorted((tid,r["w"],r["l"],r["t"]) for tid,r in records.items())
        changed=not previous or any(any(r[k]!=previous[tid][k] for k in ("w","l","t")) for tid,r in records.items())
        if not changed:return
        order=sorted(records.values(),key=lambda r:(-r["w"],-r["pf"],r["name"].casefold()))
        leader=order[0]; points=max(order,key=lambda r:r["pf"])
        def rec(r):return f"{r['w']}-{r['l']}-{r['t']}"
        body=[f"{leader['name']} leads the displayed win/points-for ordering at {rec(leader)}. {points['name']} has the highest recorded season points for ({points['pf']:.2f})."]
        if previous:
            updates=[f"{r['name']}: {rec(previous[tid])} to {rec(r)}" for tid,r in records.items() if any(r[k]!=previous[tid][k] for k in ("w","l","t"))]
            body.append("Record changes since the last published standings report: "+ "; ".join(updates)+".")
        body.extend([f"{i+1}. {r['name']} — {rec(r)} · {r['pf']:.2f} points for." for i,r in enumerate(order)])
        body.append("Ordered by wins, then recorded points for. This is a standings snapshot, not official playoff seeding or confirmation of specific matchup results.")
        self.publish(["standings",key],"Matchups",f"League standings: {leader['name']} tops the table",
            f"{leader['name']} sits at {rec(leader)}; {points['name']} leads in total fantasy points. See all 12 franchises.",body,SHEET,False,"Standings report")
        self.state["standings"]=records

    def roster_activity(self, roster, prior, updated, complete):
        # Compare only complete count-reconciled sheet snapshots; never infer waiver/trade method.
        if not prior or not prior.get("rosterComplete") or not complete:return
        before=prior.get("roster",{})
        day=self.now.astimezone(ZoneInfo("America/New_York")).date().isoformat()
        daily=self.state.get("rosterDigest",{})
        changes=daily.get("changes",{}) if daily.get("day")==day else {}
        new=0
        for action,ids,source in (("Added to roster",roster.keys()-before.keys(),roster),("No longer on roster",before.keys()-roster.keys(),before)):
            for pid in sorted(ids):
                r=source[pid];key=digest(action,pid,r["teamId"],iso(updated))
                if key in changes:continue
                changes[key]=f"{r['team']} — {r['name']}: {action.lower()}."
                new+=1
        if not new:return
        self.state["rosterDigest"]={"day":day,"changes":changes}
        self.publish(["roster-digest",day],"Roster Moves","Around the league: roster activity",
            f"{len(changes)} roster entries or departures recorded today.",
            list(changes.values())+["These are changes between reconciled league roster snapshots. The acquisition or release method, bid and timing are not established by these changes alone."],
            SHEET,False,"Roster activity",revise=True)

    def sheet(self, data, injury_fallback):
        if data.get("schema")!=1 or int(data.get("season",0))!=self.season: raise ValueError("Wrong sheet schema or season")
        teams={ident(r[0]):item_text(r[1]) for r in data["teams"]}
        if len(teams)!=12 or not all(teams.values()) or len(data["cap"])!=12: raise ValueError("Incomplete league")
        updated=stamp(data["sourceUpdated"])
        if updated>self.now+timedelta(minutes=15) or self.now-updated>timedelta(hours=48): raise ValueError("Sheet sync timestamp stale or invalid")
        prior=self.state.get("sheet")
        if prior and updated<stamp(prior["updated"]): raise ValueError("Sheet timestamp regressed")
        roster={}
        counts={t:0 for t in teams}
        for r in data["players"]:
            if len(r)<10 or r[9]!="ACTIVE": continue
            pid,tid=ident(r[0]),ident(r[1])
            if tid not in teams or pid in roster or not item_text(r[2]): raise ValueError("Invalid player mapping")
            counts[tid]+=1
            roster[pid]={"name":item_text(r[2]),"team":teams[tid],"teamId":tid,"status":item_text(r[6]).upper(),"salary":r[5] if isinstance(r[5],(int,float)) and math.isfinite(r[5]) else None}
        if not all(counts.values()): raise ValueError("Incomplete sheet roster")
        for tid in teams:
            members=[r for r in roster.values() if r["teamId"]==tid and r["salary"] is not None]
            top=sorted(members,key=lambda r:-r["salary"])[:5]
            for rec in top:
                if rec["salary"]>=10: rec["highSalary"]=True
        event_rows=data.get("events")
        if not isinstance(event_rows,list): raise ValueError("Missing event list")
        keys=[]; confirmed=set()
        for r in event_rows:
            if not isinstance(r,list) or len(r)<7: continue
            key=digest(r)
            keys.append(key)
            action=item_text(r[3]).upper()
            if action not in TRADE|SIGN: continue
            try:
                when=stamp(r[0]); to=ident(r[5]); player=item_text(r[2])
                if to not in teams or not player or when>self.now+timedelta(minutes=15): continue
                if action in TRADE:
                    fr=ident(r[4])
                    if fr not in teams or fr==to: continue
                    confirmed.add((player.casefold(),fr,to))
                if not prior or key in prior["events"] or when<stamp(prior["updated"])-timedelta(days=7): continue
                if action in TRADE:
                    self.publish(["event",key],"Trades",f"{teams[to]} acquires {player}",
                      f"League contract records show {player} traded from {teams[fr]} to {teams[to]}.",[
                      f"The league feed records a {action.lower()} for {player} from {teams[fr]} to {teams[to]}.",
                      "The complete trade package and any draft-pick compensation are not specified in this record."
                      ],SHEET,True,"Recorded trade")
                else:
                    self.publish(["event",key],"Offseason",f"{teams[to]}: {player} {action.lower().replace('approved ','')}",
                      f"{teams[to]} has a recorded contract event for {player}.",
                      [f"The league feed records {action.lower()} for {player}. See the franchise contract records for the current salary and term."],SHEET,False,"Recorded signing")
            except (TypeError,ValueError,IndexError): continue
        if prior:
            for pid, rec in roster.items():
                old=prior["roster"].get(pid)
                if not old or old["teamId"]==rec["teamId"]: continue
                if (rec["name"].casefold(),old["teamId"],rec["teamId"]) in confirmed: continue
                self.publish(["movement",pid,old["teamId"],rec["teamId"],iso(updated)],"Trades",
                  f"{rec['name']} changes franchises",f"{rec['name']} is now rostered by {rec['team']}, previously {old['team']}.",
                  ["The live league roster changed between syncs. The method of acquisition is not established by this change alone.",
                    "Trade terms, if any, should be confirmed by the commissioner. This is a roster movement report, not confirmation of a trade."],SHEET,False,"Roster movement")
        history=data.get("rookieHistory")
        draft=prior.get("draft",{}) if prior else {}
        draft_initialized=prior is not None and prior.get("draftReady",False)
        draft_ready=draft_initialized
        if isinstance(history,dict) and isinstance(history.get("rows"),list):
            updated_draft={}
            for r in history["rows"]:
                try:
                    year,pick=int(r[0]),int(r[1])
                    player=item_text(r[5]); team=item_text(r[3])
                    if year<self.season or not 1<=pick<=48 or player.upper() in PLACEHOLDERS or not team: continue
                    key=f"{year}-{pick}"; updated_draft[key]=player
                    if draft_initialized and key not in draft:
                        self.publish(["draft",key],"Draft",f"{team} selects {player}",
                           f"{player} is recorded as pick {pick} in the {year} rookie draft.",[
                           f"The rookie draft history now lists {team} selecting {player} at overall pick {pick}.",
                           "Contract length may be assigned after the draft; refer to the league sheet for official terms."],SHEET,False,"Draft selection")
                except (TypeError,ValueError,IndexError): continue
            draft={**draft,**updated_draft}; draft_ready=True
        complete=all(len(r)>7 and r[7]==counts.get(ident(r[0])) for r in data["teams"])
        complete=complete and all(len(r)>10 and r[10]==r[1] for r in data["players"] if len(r)>=10 and r[9]=="ACTIVE")
        self.roster_activity(roster,prior,updated,complete)
        self.state["sheet"]={"rosterComplete":complete,"updated":iso(updated),"roster":roster,"events":sorted(set(keys)|set(prior["events"] if prior else [])),"draft":draft,"draftReady":draft_ready}
        self.standings(data,teams)
        if injury_fallback: self.injuries(roster,SHEET,iso(updated))

    def weekly_roundup(self, data, teams, current, regular, completed_season):
        # Only complete ESPN periods; never publish an in-progress outcome.
        for week in sorted({int(m.get("matchupPeriodId",0)) for m in data["schedule"]}):
            if week < max(1,current-1) or not (week < current or completed_season and week == current): continue
            scheduled=[m for m in data["schedule"] if m.get("matchupPeriodId")==week]
            pairings=[m for m in scheduled if (m.get("home") or {}).get("teamId") and (m.get("away") or {}).get("teamId")]
            # A regular-season slate requires all 12 franchises; postseason bye records are allowed.
            if not pairings or (week<=regular and len(pairings)!=6): continue
            results=[]; participants=set()
            try:
                for m in pairings:
                    h,a=ident(m["home"]["teamId"]),ident(m["away"]["teamId"])
                    if h==a or h in participants or a in participants: raise ValueError("Duplicate participant")
                    participants.update((h,a))
                    winner=m.get("winner")
                    if winner not in {"HOME","AWAY","TIE"}: raise ValueError("Unsettled matchup")
                    hs,aas=number(m["home"]["totalPoints"]),number(m["away"]["totalPoints"])
                    if (winner=="HOME" and hs<aas) or (winner=="AWAY" and aas<hs) or (winner=="TIE" and hs!=aas): raise ValueError("Inconsistent result")
                    results.append((teams[h],teams[a],hs,aas,winner,item_text(m.get("playoffTierType"))))
            except (KeyError,TypeError,ValueError): continue
            if not results: continue
            high=max(((points,name) for h,a,hs,aas,_,_ in results for name,points in ((h,hs),(a,aas))),key=lambda x:x[0])
            tight=min(results,key=lambda r:abs(r[2]-r[3])); spread=abs(tight[2]-tight[3])
            body=[f"Highest matchup score: {high[1]} with {high[0]:.2f} fantasy points.",f"Closest result: {tight[0]} vs. {tight[1]}, a margin of {spread:.2f} points."]
            for h,a,hs,aas,w,tier in sorted(results,key=lambda r:-max(r[2],r[3])):
                outcome=h+' wins' if w=='HOME' else a+' wins' if w=='AWAY' else 'Tie'
                body.append(f"{a} {aas:.2f} — {h} {hs:.2f} · {outcome}"+(f" · {label(tier)}" if tier and tier!='NONE' else '')+'.')
            body.append("Highest and closest are among the published completed matchups, not season awards. All results are the ESPN-recorded totals. Open League Central to review the box scores.")
            postseason=week>regular
            stage=f"Postseason round {week-regular}" if postseason else f"Week {week}"
            self.publish(["weekly-roundup",week],"Playoffs" if postseason else "Matchups",f"{stage} roundup: {high[1]} posts {high[0]:.2f}",f"{len(results)} completed matchups; closest margin {spread:.2f} points.",body,ESPN_SOURCE,False,"Round recap",revise=True)
        # Champion only when ESPN has explicitly finalized the season, and a single
        # winners-bracket matchup is present in the verified terminal period.
        if completed_season:
            title_games=[m for m in data["schedule"] if m.get("matchupPeriodId")==current and m.get("playoffTierType")=="WINNERS_BRACKET" and (m.get("home") or {}).get("teamId") and (m.get("away") or {}).get("teamId")]
            if len(title_games)==1:
                m=title_games[0]
                try:
                    if m.get("winner") not in {"HOME","AWAY"}: return
                    w=m["home"] if m["winner"]=="HOME" else m["away"]; l=m["away"] if m["winner"]=="HOME" else m["home"]
                    ws,ls=number(w["totalPoints"]),number(l["totalPoints"])
                    if ws<ls:return
                    champion,runner=teams[ident(w["teamId"])],teams[ident(l["teamId"])]
                    self.publish(["season-championship",current],"Playoffs",f"{champion} claims the {self.season} championship",f"{champion} defeats {runner}, {ws:.2f}–{ls:.2f}.",[f"ESPN records {champion} as the winner of the final winners-bracket matchup: {ws:.2f}–{ls:.2f} over {runner}.","The season is marked complete by ESPN."],ESPN_SOURCE,True,"Championship recap",revise=True)
                except (KeyError,ValueError,TypeError): pass

    def espn(self,data):
        if int(data.get("id",0))!=25556 or int(data.get("seasonId",0))!=self.season: raise ValueError("Wrong ESPN league or season")
        teams={}
        for t in data["teams"]:
            tid=ident(t["id"])
            name=item_text(t.get("name")) or " ".join(filter(None,[item_text(t.get("location")),item_text(t.get("nickname"))]))
            if not name: raise ValueError("Missing ESPN team name")
            teams[tid]=name
        if len(teams)!=12: raise ValueError("Incomplete ESPN teams")
        status=data["status"]; current=int(status["currentMatchupPeriod"])
        if current<1: raise ValueError("No active matchup period")
        regular=int(data["settings"]["scheduleSettings"]["matchupPeriodCount"])
        schedule=data["schedule"]
        if not isinstance(schedule,list) or not schedule or regular<1: raise ValueError("Missing ESPN schedule")
        completed_season=(status.get("isActive") is False and current>regular
            and isinstance(status.get("finalScoringPeriod"),int)
            and isinstance(status.get("latestScoringPeriod"),int)
            and status["latestScoringPeriod"]>=status["finalScoringPeriod"]
            and current>=max(int(m.get("matchupPeriodId",0)) for m in schedule))
        floor=self.state.get("matchupFloor",max(1,current-1))
        if current<floor: raise ValueError("ESPN matchup period regressed")
        self.state["matchupFloor"]=floor
        previews={}
        for m in schedule:
            try:
                week=int(m["matchupPeriodId"]); mid=ident(m["id"])
                h,a=ident(m["home"]["teamId"]),ident(m["away"]["teamId"])
                home,away=teams[h],teams[a]
                if h==a: continue
                if week>=current-1 and week>regular: print(f"Postseason matchup key {self.season}:{week}:{mid}: {away} vs {home}")
                tier=item_text(m.get("playoffTierType"))
                config=self.config.get("specialMatchups",{}).get(f"{self.season}:{week}:{mid}",{})
                category="Tournament" if config.get("category")=="Tournament" else ("Playoffs" if week>regular else "Matchups")
                if config.get("category")=="Playoffs" and week>regular: category="Playoffs"
                stage=item_text(config.get("stage")) or ("Postseason" if category=="Playoffs" else "Tournament" if category=="Tournament" else "Week "+str(week))
                if week==current and not completed_season:
                    previews.setdefault((week,category,stage),[]).append(f"{away} vs. {home}")
                if week<floor or not (week<current or (completed_season and week==current)): continue
                winner=m.get("winner")
                if winner not in {"HOME","AWAY","TIE"}: continue
                hs=number(m["home"]["totalPoints"]); aas=number(m["away"]["totalPoints"])
                # Require the official winner marker; do not infer from live points or a tied score.
                if winner=="TIE":
                    title=f"{home} and {away} tie {hs:.2f}–{aas:.2f}"
                    summary=f"{stage}: ESPN records a tie."
                else:
                    w,l,ws,ls=(home,away,hs,aas) if winner=="HOME" else (away,home,aas,hs)
                    title=f"{w} defeats {l}, {ws:.2f}–{ls:.2f}"
                    summary=f"{stage}: ESPN records {w} as the matchup winner."
                    if config.get("championship") is True and category in {"Playoffs","Tournament"}:
                        title=f"{w} wins the {stage}"
                        summary=f"{w} defeats {l}, {ws:.2f}–{ls:.2f}, in the commissioner-designated championship matchup."
                    elif config.get("advances") is True and category in {"Playoffs","Tournament"}:
                        title=f"{w} advances in the {stage}"
                        summary=f"{w} defeats {l}, {ws:.2f}–{ls:.2f}, in a commissioner-designated advancement matchup."
                self.publish(["result",week,mid],category,title,summary,
                   [f"Final ESPN matchup totals: {away} {aas:.2f}, {home} {hs:.2f}.",summary,
                    ("The ESPN playoff bracket labels this matchup "+label(tier)+"." if tier else "Results use ESPN's recorded matchup winner and final totals.")],
                   ESPN_SOURCE,False,"Final recap",revise=True)
            except (KeyError,IndexError,TypeError,ValueError): continue
        for (week,category,stage),pairs in previews.items():
            self.publish(["preview",week,category,stage],category,f"{stage} matchup preview",
              f"{len(pairs)} published FFDL II matchups to follow.",["The published slate includes:"]+sorted(set(pairs))+["Check ESPN for updated lineups, projections and scores."],ESPN_SOURCE,False,"Matchup preview",revise=True)
        self.weekly_roundup(data,teams,current,regular,completed_season)
        # Roster list may be omitted by ESPN or inaccessible. Only compare complete returns.
        roster={}
        try:
            for t in data["teams"]:
                tid=ident(t["id"]); entries=t["roster"]["entries"]
                if not entries: raise ValueError("Missing roster")
                for e in entries:
                    p=e["playerPoolEntry"]["player"]; pid=ident(p["id"])
                    if pid in roster or not item_text(p["fullName"]): raise ValueError("Invalid ESPN roster")
                    week=data.get("scoringPeriodId")
                    projection=None
                    for stat in p.get("stats",[]) or []:
                        if isinstance(stat,dict) and week is not None and stat.get("seasonId")==self.season and stat.get("scoringPeriodId")==week and stat.get("statSourceId")==1 and stat.get("statSplitTypeId")==1:
                            try: projection=number(stat.get("appliedTotal"))
                            except ValueError: pass
                            break
                    position={1:"QB",2:"RB",3:"WR",4:"TE"}.get(p.get("defaultPositionId"),"")
                    roster[pid]={"name":p["fullName"],"team":teams[tid],"teamId":tid,"status":item_text(p.get("injuryStatus")).upper(),
                        "week":week,"starter":e.get("lineupSlotId") in {0,2,4,6,23},"projection":projection,"position":position}
        except (KeyError,TypeError,ValueError): return False
        if not roster or not all(r["status"] for r in roster.values()): return False
        self.injuries(roster,ESPN_SOURCE,iso(self.now)); return True

    def scoring_highlights(self, league, box, nfl, week, period):
        # Explicit weekly scoring only; never use matchup aggregates or projections.
        if any(x.get("id")!=25556 or x.get("seasonId")!=self.season for x in (league,box)):
            raise ValueError("Wrong league/season")
        if box.get("scoringPeriodId")!=week or nfl.get("season",{}).get("year")!=self.season or nfl.get("season",{}).get("type")!=2 or nfl.get("week",{}).get("number")!=week:
            raise ValueError("Wrong scoring week")
        settings=league["settings"]["scheduleSettings"]
        if week not in settings.get("matchupPeriods",{}).get(str(period),[period]): raise ValueError("Week not in matchup")
        teams={ident(t["id"]):item_text(t.get("name")) or " ".join(filter(None,[item_text(t.get("location")),item_text(t.get("nickname"))])) for t in league["teams"]}
        if len(teams)!=12 or not all(teams.values()): raise ValueError("Incomplete teams")
        expected={ident(m["id"]):(ident(m["home"]["teamId"]),ident(m["away"]["teamId"])) for m in league["schedule"] if m.get("matchupPeriodId")==period and (m.get("home") or {}).get("teamId") and (m.get("away") or {}).get("teamId")}
        eastern=ZoneInfo("America/New_York"); today=self.now.astimezone(eastern).date()
        games={}
        for event in nfl.get("events",[]):
            try:
                c=event["competitions"][0]; st=c.get("status",event.get("status",{})).get("type",{})
                day=stamp(event["date"]).astimezone(eastern).date()
                if day not in {today,today-timedelta(days=1)} or st.get("state") not in {"in","post"}: continue
                for t in c["competitors"]: games[ident(t["team"]["id"])]=(day,st.get("completed") is True)
            except (KeyError,TypeError,ValueError,IndexError): continue
        regular=int(settings["matchupPeriodCount"])
        for m in box["schedule"]:
            try:
                if m.get("matchupPeriodId")!=period: continue
                mid=ident(m["id"]); pair=tuple(ident(m[side]["teamId"]) for side in ("home","away"))
                if expected.get(mid)!=pair or pair[0]==pair[1]: continue
                byday={}; seen=set()
                for side,tid in zip(("home","away"),pair):
                    entries=m[side]["rosterForCurrentScoringPeriod"]["entries"]
                    if not isinstance(entries,list) or not entries: raise ValueError("Incomplete lineup")
                    for e in entries:
                        if e.get("lineupSlotId") not in {0,2,4,6,23}: continue
                        q=e["playerPoolEntry"]; p=q["player"]; pid=ident(p["id"])
                        if pid in seen: raise ValueError("Duplicate player")
                        seen.add(pid)
                        game=games.get(str(p.get("proTeamId")))
                        if not game: continue
                        pos={1:"QB",2:"RB",3:"WR",4:"TE"}.get(p.get("defaultPositionId"))
                        if not pos or not item_text(p.get("fullName")): continue
                        weekly=next((s for s in p.get("stats",[]) if s.get("seasonId")==self.season and s.get("scoringPeriodId")==week and s.get("statSourceId")==0 and s.get("statSplitTypeId")==1),None)
                        try: pts=number(weekly.get("appliedTotal") if weekly is not None else q.get("appliedStatTotal"))
                        except ValueError: continue
                        day,done=game
                        byday.setdefault(day,{}).setdefault(tid,[]).append((pts,p["fullName"],pos,done))
                for day, groups in byday.items():
                    features=[]
                    for tid, players in groups.items():
                        players.sort(reverse=True)
                        qualified=[p for p in players if p[0]>=(30 if p[2]=="QB" else 25)]
                        if len(players)>=2 and players[1][0]>=18 and players[0][0]+players[1][0]>=45:
                            chosen=players[:2]+[p for p in qualified if p not in players[:2]]
                            headline=f"{teams[tid]}: {chosen[0][1]} and {chosen[1][1]} combine for {chosen[0][0]+chosen[1][0]:.2f}"
                        elif qualified:
                            chosen=qualified; headline=f"{teams[tid]}: {chosen[0][1]} posts {chosen[0][0]:.2f}"
                        else: continue
                        features.append((sum(p[0] for p in chosen),headline,teams[tid],chosen))
                    if not features: continue
                    features.sort(reverse=True)
                    provisional=any(not p[3] for _,_,_,chosen in features for p in chosen)
                    title=features[0][1]+(" points so far" if provisional else " fantasy points")
                    summary=f"Week {week} scoring highlights · {teams[pair[1]]} vs. {teams[pair[0]]} · {day.strftime('%b %d')}"
                    body=[f"{name}: "+", ".join(f"{p[1]} ({p[0]:.2f} fantasy points"+(", live" if not p[3] else "")+")" for p in chosen)+"." for _,_,name,chosen in features]
                    body.append("Starting-lineup fantasy points from ESPN for this scoring day. "+("Live totals are provisional and can change. " if provisional else "NFL game totals may still receive stat corrections. ")+"These highlights do not declare a fantasy matchup winner.")
                    special=self.config.get("specialMatchups",{}).get(f"{self.season}:{period}:{mid}",{})
                    category="Tournament" if special.get("category")=="Tournament" else "Playoffs" if period>regular else "Matchups"
                    # Update the same story rather than generating repeated articles during games.
                    key=["scoring-day",week,mid,str(day)]
                    self.publish(key,category,title,summary,body,ESPN_SOURCE,False,"Scoring highlights",revise=True)
            except (KeyError,TypeError,ValueError,IndexError): continue

    def collect_highlights(self, league, offline_box=None, offline_nfl=None):
        status=league["status"]; week=league.get("scoringPeriodId") or status.get("latestScoringPeriod")
        if not isinstance(week,int) or not 1<=week<=18: return
        settings=league["settings"]["scheduleSettings"]; periods=settings.get("matchupPeriods",{})
        # Check the current and preceding NFL week for late Sunday/Monday recaps.
        for w in ([week] if offline_box else [week,week-1]):
            if w<1: continue
            matches=[int(k) for k,v in periods.items() if w in v]
            period=matches[0] if len(matches)==1 else w if not periods else None
            if period is None: continue
            try:
                nfl=offline_nfl or fetch(f"https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates={self.season}&seasontype=2&week={w}")
                if not offline_nfl:
                    today=self.now.astimezone(ZoneInfo("America/New_York")).date()
                    if not any(stamp(e["date"]).astimezone(ZoneInfo("America/New_York")).date() in {today,today-timedelta(days=1)} for e in nfl.get("events",[]) if e.get("date")): continue
                box=offline_box or fetch(ESPN.format(season=self.season)+f"&scoringPeriodId={w}&matchupPeriodId={period}&view=mBoxscore&view=mLiveScoring")
                self.scoring_highlights(league,box,nfl,w,period)
            except Exception as exc:
                print("Scoring highlights unavailable ("+type(exc).__name__+")",file=sys.stderr)

    def finish(self):
        self.archive["articles"]=sorted(self.articles.values(),key=lambda a:(a["publishedAt"],a["id"]),reverse=True)
        return self.archive,self.state

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--root",type=Path,default=Path(__file__).resolve().parents[1])
    p.add_argument("--sheet-fixture",type=Path)
    p.add_argument("--espn-fixture",type=Path)
    p.add_argument("--offline",action="store_true")
    p.add_argument("--box-fixture",type=Path)
    p.add_argument("--nfl-fixture",type=Path)
    p.add_argument("--now",help="ISO time for offline tests only")
    args=p.parse_args()
    if args.now and not args.offline: p.error("--now requires --offline")
    root=args.root; now=stamp(args.now) if args.now else datetime.now(UTC)
    cfg=read(root/"newsroom-config.json",{"season":2026,"specialMatchups":{}})
    season=int(cfg["season"])
    archive=read(root/"generated-news.json",{"schema":1,"articles":[]})
    state=read(root/"newsroom-state.json",{"schema":1})
    service=News(archive,state,now,season,cfg)
    good=[]; espn_inj=False
    for name in ("ESPN","Sheet"):
        try:
            if name=="ESPN":
                if args.espn_fixture: data=read(args.espn_fixture,{})
                elif args.offline: continue
                else: data=fetch(ESPN.format(season=season))
                espn_inj=service.espn(data)
                if args.box_fixture and args.nfl_fixture: service.collect_highlights(data,read(args.box_fixture,{}),read(args.nfl_fixture,{}))
                elif not args.offline: service.collect_highlights(data)
            else:
                if args.sheet_fixture: data=read(args.sheet_fixture,{})
                elif args.offline: continue
                else:
                    m=re.search(r"const FEED_URL='(https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec)'", (root/"index.html").read_text())
                    if not m: raise ValueError("Live feed URL not configured")
                    data=fetch(m.group(1))
                service.sheet(data,not espn_inj)
            good.append(name)
            print(name+": source validated")
        except Exception as exc:
            # Do not print URLs, response bodies or credentials in public logs.
            print(name+": source unavailable or incompatible ("+type(exc).__name__+")",file=sys.stderr)
    if not good: raise SystemExit("No source validated; archive unchanged.")
    archive,state=service.finish()
    archive["lastSuccessfulSources"]=good
    # Update heartbeat on each UTC day or changed source set, not every poll.
    today=now.date().isoformat()
    if archive.get("checkedDate")!=today: archive["checkedDate"]=today
    write(root/"generated-news.json",archive); write(root/"newsroom-state.json",state)
    print(f"{service.added} new articles; {len(archive['articles'])} total.")

if __name__=="__main__": main()
