"""Read public leaderboard snapshots. No Supabase write credentials are used."""
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen
from relay_client import get_trends


def settings():
    values = {}
    path = Path(__file__).resolve().parents[1] / '.env'
    if path.exists():
        for line in path.read_text().splitlines():
            key, sep, value = line.strip().partition('=')
            if sep and key in ('SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY'):
                values[key] = value.strip().strip('\"\'')
    url = os.getenv('SUPABASE_URL', values.get('SUPABASE_URL', '')).rstrip('/')
    key = os.getenv('SUPABASE_PUBLISHABLE_KEY', values.get('SUPABASE_PUBLISHABLE_KEY', ''))
    parsed = urlparse(url)
    if (parsed.scheme != 'https' or not parsed.hostname or parsed.username
            or parsed.password or parsed.path or parsed.query or parsed.fragment
            or not key.startswith('sb_publishable_')):
        raise ValueError('Configure SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in electron/.env.')
    return url, key


def get_leaderboard(cur=None, period='all_time'):
    if period not in ('all_time', 'weekly'):
        raise ValueError('Choose All-Time or Weekly.')
    url, key = settings()
    metric = 'total_seconds' if period == 'all_time' else 'weekly_seconds'
    query = {
        'select': f'user_id,display_name,{metric},updated_at',
        'sharing_enabled': 'eq.true',
        'order': f'{metric}.desc,user_id.asc',
        'limit': '100',
    }
    if period == 'weekly':
        now = datetime.now(timezone.utc)
        monday = (now - timedelta(days=now.weekday())).replace(
            hour=0, minute=0, second=0, microsecond=0)
        query['updated_at'] = 'gte.' + monday.isoformat()
    request = Request(url + '/rest/v1/leaderboard_profiles?' + urlencode(query),
                      headers={'apikey': key, 'Accept': 'application/json'})
    try:
        with urlopen(request, timeout=10) as response:
            rows = json.load(response)
        if not isinstance(rows, list):
            raise ValueError()
        trends = get_trends([row['user_id'] for row in rows if row.get('user_id')])
        return [{'PublicID': row.get('user_id'), 'DisplayName': str(row['display_name']),
                 'Seconds': max(0, int(row[metric])),
                 'CurrentWeekSeconds': trends.get(row.get('user_id'), {}).get('CurrentWeekSeconds'),
                 'PreviousWeekSeconds': trends.get(row.get('user_id'), {}).get('PreviousWeekSeconds'),
                 'UpdatedAt': row.get('updated_at')} for row in rows]
    except HTTPError as error:
        if error.code in (401, 403):
            raise ValueError('Leaderboard access denied. Check the publishable key and read policy.') from None
        raise ValueError('Supabase leaderboard is unavailable. Please try again.') from None
    except (URLError, TimeoutError, OSError, ValueError, KeyError, TypeError):
        raise ValueError('Could not load the leaderboard. Check your connection and try again.') from None


def get_user_rank(cur, user_id, period='all_time'):
    from leaderboard_sync import get_leaderboard_status
    state = get_leaderboard_status(cur, user_id)
    if not state['Available'] or not state['Enabled'] or not state.get('PublicID'):
        return None
    if period not in ('all_time', 'weekly'):
        raise ValueError('Choose All-Time or Weekly.')
    url, key = settings()
    metric = 'total_seconds' if period == 'all_time' else 'weekly_seconds'
    common = {'sharing_enabled': 'eq.true'}
    if period == 'weekly':
        now = datetime.now(timezone.utc)
        monday = (now - timedelta(days=now.weekday())).replace(
            hour=0, minute=0, second=0, microsecond=0)
        common['updated_at'] = 'gte.' + monday.isoformat()
    own_query = {**common, 'select': metric, 'user_id': 'eq.' + state['PublicID'], 'limit': '1'}
    try:
        with urlopen(Request(url + '/rest/v1/leaderboard_profiles?' + urlencode(own_query),
                             headers={'apikey': key}), timeout=10) as response:
            rows = json.load(response)
        if not rows:
            return None
        seconds = int(rows[0][metric])
        query = {**common, 'select': 'user_id',
                 'or': f"({metric}.gt.{seconds},and({metric}.eq.{seconds},user_id.lt.{state['PublicID']}))"}
        with urlopen(Request(url + '/rest/v1/leaderboard_profiles?' + urlencode(query),
                             headers={'apikey': key, 'Prefer': 'count=exact'},
                             method='HEAD'), timeout=10) as response:
            count = int(response.headers['Content-Range'].rsplit('/', 1)[1])
        return {'Rank': count + 1, 'Seconds': seconds}
    except (HTTPError, URLError, TimeoutError, OSError, ValueError, KeyError, TypeError):
        raise ValueError('Could not load your rank. Please try again.') from None
