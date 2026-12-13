"""Desktop transport. Holds a limited publisher token, never a Supabase secret."""
import json
import os
import ssl
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlparse, urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]


def get_trends(public_ids):
    """Optional public comparisons; failed reads must not hide the rankings."""
    if not public_ids:
        return {}
    try:
        url, _ = settings()
        query = urlencode({'ids': ','.join(public_ids)}, safe=',')
        context = ssl.create_default_context(cafile=str(ROOT / 'certs' / 'relay.pem'))
        with urlopen(url + '/v1/trends?' + query, context=context, timeout=5) as response:
            result = json.load(response)
        return result if isinstance(result, dict) else {}
    except (OSError, ValueError, TypeError):
        return {}


def settings():
    values = {}
    config = ROOT / '.env.relay'
    if config.exists():
        for line in config.read_text().splitlines():
            name, separator, value = line.partition('=')
            if separator:
                values[name.strip()] = value.strip()
    url = os.getenv('HOURGLASS_RELAY_URL', values.get('HOURGLASS_RELAY_URL', '')).rstrip('/')
    token = os.getenv('HOURGLASS_RELAY_TOKEN', values.get('HOURGLASS_RELAY_TOKEN', ''))
    parsed = urlparse(url)
    if (parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password
            or parsed.query or parsed.fragment or parsed.path or not 32 <= len(token) <= 128):
        raise ValueError('Configure the server URL and your publisher token in electron/.env.relay.')
    return url, token


def publish(url, token, public_id, payload):
    # Trust only the deployed relay certificate; never disable TLS verification.
    context = ssl.create_default_context(cafile=str(ROOT / 'certs' / 'relay.pem'))
    req = Request(url + '/v1/profiles/' + quote(public_id, safe=''), method='PUT',
                  data=json.dumps(payload).encode(),
                  headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})
    try:
        with urlopen(req, context=context, timeout=30) as response:
            result = json.load(response)
        if not isinstance(result, dict) or result.get('ok') is not True:
            raise ValueError()
    except HTTPError as error:
        if error.code in (401, 403):
            raise ValueError('The relay rejected this publisher credential or profile ownership.') from None
        raise ValueError('The relay could not publish this update. It will be retried.') from None
    except (URLError, TimeoutError, OSError, ValueError):
        raise ValueError('Could not reach the publishing server. The update will be retried.') from None
