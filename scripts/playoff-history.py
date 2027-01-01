#!/usr/bin/env python3
"""Archive only publicly exposed, validated ESPN playoff schedules. No account or roster data."""
from pathlib import Path
import argparse
from insider import fetch,read,write

def project(x,y):
    if x.get("id") != 25556 or x.get("seasonId") != y: raise ValueError("Wrong league or season")
    if sorted(t["id"] for t in x["teams"])!=list(range(1,13)): raise ValueError("Incomplete team list")
    settings=x["settings"]["scheduleSettings"]
    regular=settings["matchupPeriodCount"]
    if not isinstance(regular,int) or not 1<=regular<=17: raise ValueError("Invalid season schedule")
    status=x["status"]
    if not isinstance(status.get("currentMatchupPeriod"),int) or status["currentMatchupPeriod"]<=regular: raise ValueError("No postseason")
    teams=[{k:t[k] for k in ("id","name","location","nickname","playoffSeed") if k in t} for t in x["teams"]]
    for t,original in zip(teams,x["teams"]):
        overall=original.get("record",{}).get("overall",{})
        t["record"]={"overall":{k:overall[k] for k in ("wins","losses","ties") if k in overall}}
    matches=[]
    for m in x["schedule"]:
        if not isinstance(m.get("matchupPeriodId"),int) or m["matchupPeriodId"]<=regular or not isinstance(m.get("id"),int): continue
        v={k:m[k] for k in ("id","matchupPeriodId","playoffTierType","winner") if k in m}
        for side in ("home","away"):
            if m.get(side): v[side]={k:m[side][k] for k in ("teamId","totalPoints","totalPointsLive","totalProjectedPoints","totalProjectedPointsLive","pointsByScoringPeriod") if k in m[side]}
        matches.append(v)
    if not matches or not any(m.get("winner") in {"HOME","AWAY","TIE"} for m in matches): raise ValueError("No completed postseason matches")
    return {"id":25556,"seasonId":y,"status":{k:status[k] for k in ("currentMatchupPeriod","latestScoringPeriod","finalScoringPeriod","isActive") if k in status},"settings":{"scheduleSettings":{k:settings[k] for k in ("matchupPeriodCount","playoffTeamCount","matchupPeriods") if k in settings}},"teams":teams,"schedule":matches}

def main():
    parser=argparse.ArgumentParser();parser.add_argument("--root",type=Path,default=Path(__file__).resolve().parents[1]);a=parser.parse_args()
    path=a.root/"playoff-history.json"; archive=read(path,{"schema":1,"seasons":{}})
    if archive.get("schema")!=1 or not isinstance(archive.get("seasons"),dict): raise ValueError("Invalid existing archive")
    success=0
    for y in range(2018,2026):
        try:
            url=f"https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/{y}/segments/0/leagues/25556?view=mMatchup&view=mMatchupScore&view=mTeam&view=mSettings"
            archive["seasons"][str(y)]=project(fetch(url),y);success+=1;print(f"{y}: verified")
        except Exception as e: print(f"{y}: unavailable ({type(e).__name__}, HTTP {getattr(e, 'code', 'unknown')}); previous archive retained")
    if success: write(path,archive)
    else: print("No historical seasons verified; archive unchanged.")
if __name__=="__main__":main()
