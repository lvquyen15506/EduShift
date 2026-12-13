"""Guard against accidental route loss or signature drift across API refactors."""

from pathlib import Path

from fastapi.routing import APIRoute

from app.main import app

INVENTORY_PATH = Path(__file__).with_name('route_inventory.txt')


def _iter_api_routes():
    for item in app.routes:
        if isinstance(item, APIRoute):
            yield item
        elif hasattr(item, 'effective_route_contexts'):
            for ctx in item.effective_route_contexts():
                if isinstance(ctx.original_route, APIRoute):
                    yield ctx


def test_route_inventory_matches_baseline():
    actual = sorted(
        f'{method} {route.path}' for route in _iter_api_routes() for method in sorted(route.methods or ())
    )
    expected = [
        line.strip() for line in INVENTORY_PATH.read_text(encoding='utf-8').splitlines() if line.strip()
    ]
    assert len(actual) == 100
    assert actual == expected
