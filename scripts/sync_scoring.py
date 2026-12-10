import json, urllib.request, urllib.error, datetime, os, pathlib

BASE = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2026/segments/0/leagues/25556'
def get(url, filt=None):
    headers = {'User-Agent':'Mozilla/5.0', 'Accept':'application/json'}
    if filt is not None:
        headers['X-Fantasy-Filter'] = json.dumps(filt, separators=(',', ':'))
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        print(f'HTTP {exc.code}: {url}: {exc.read(2000).decode(errors="replace")}', flush=True)
        raise

status = get(BASE+'?view=mSettings')['status']
week = int(os.environ.get('COMPLETED_WEEK') or min(18, int(status['latestScoringPeriod'])-1))
if not 1 <= week <= 18:
    raise ValueError(f'Invalid completed week: {week}')
players = {}
for w in range(1, week+1):
    url = BASE+f'?view=kona_player_info&scoringPeriodId={w}'
    variants = [
        {'players':{'limit':1000,'filterStatsForCurrentSeasonScoringPeriodId':{'value':[w]}}},
        {'players':{'limit':1000}},
        {'players':{'limit':500}},
        None,
    ]
    valid = None
    for filt in variants:
        try:
            data = get(url, filt)
        except urllib.error.HTTPError as exc:
            if exc.code == 400: continue
            raise
        rows = []
        for row in data.get('players', []):
            p = row.get('player', {})
            if p.get('defaultPositionId') not in (1,2,3,4): continue
            stats = [s for s in p.get('stats',[]) if s.get('seasonId')==2026 and s.get('statSourceId')==0 and s.get('statSplitTypeId')==1 and s.get('scoringPeriodId')==w and isinstance(s.get('appliedTotal'),(int,float))]
            if stats and p.get('id') is not None: rows.append((row,stats))
        print(f'Week {w}: {len(rows)} offensive players with weekly scores', flush=True)
        if len(rows)>=100:
            valid = rows
            break
    if valid is None:
        raise RuntimeError(f'Week {w}: ESPN rejected requests or returned insufficient scoring coverage. Existing scoring.json preserved.')
    for row, stats in valid:
        p = row['player']; pid = p['id']
        if pid not in players:
            players[pid] = {**row,'player':{**p,'stats':[]}}
        players[pid]['player']['stats'].extend(stats[:1])
result = {'week':week,'updated':datetime.datetime.now(datetime.timezone.utc).isoformat(),'data':{'players':list(players.values())}}
path = pathlib.Path('scoring.json')
tmp = path.with_suffix('.tmp')
tmp.write_text(json.dumps(result,separators=(',',':')),encoding='utf-8')
tmp.replace(path)
print(f'Published {len(players)} players through week {week}',flush=True)
