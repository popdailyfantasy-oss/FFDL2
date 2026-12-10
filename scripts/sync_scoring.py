import json, urllib.request, datetime, os
base="https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2026/segments/0/leagues/25556"
def get(url, headers={}):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0",**headers}),timeout=60) as r: return json.load(r)
status=get(base+"?view=mSettings")["status"]
week=min(18,int(status["latestScoringPeriod"])-1)
if os.environ.get("COMPLETED_WEEK"): week=int(os.environ["COMPLETED_WEEK"])
assert 1<=week<=18
f={"players":{"limit":1000,"sortPercOwned":{"sortPriority":1,"sortAsc":False},"filterSlotIds":{"value":[0,2,4,6,23]},"filterStatsForCurrentSeasonScoringPeriodId":{"value":list(range(1,week+1))}}}
data=get(base+f"?view=kona_player_info&scoringPeriodId={week}",{"X-Fantasy-Filter":json.dumps(f)})
rows=data.get("players",[])
assert sum(any(s.get("seasonId")==2026 and s.get("statSourceId")==0 and s.get("statSplitTypeId")==1 and 1<=s.get("scoringPeriodId",0)<=week and isinstance(s.get("appliedTotal"),(int,float)) for s in r.get("player",{}).get("stats",[])) for r in rows)>100, "Insufficient weekly scoring coverage"
with open("scoring.json","w") as out: json.dump({"week":week,"updated":datetime.datetime.now(datetime.timezone.utc).isoformat(),"data":data},out,separators=(",",":"))
