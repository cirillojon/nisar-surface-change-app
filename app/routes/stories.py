"""Stories, findings and coverage: what the workspace's three modes call.

  • ``GET /api/stories``                    — themes and the story list
    (``?theme=&since=&until=&origin=curated|auto&sort=default|newest``)
  • ``GET /api/stories/feed``               — every story newest first, paged (the "Latest" view)
  • ``GET /api/stories/<slug>``             — one story: question, moments, hypotheses, limits, next
  • ``GET /api/stories/<slug>/series.csv``  — every NISAR value at a study site, as CSV
  • ``GET /api/findings/<slug>``            — one moment as a finding card (``?moment=N``)
  • ``GET /api/coverage-check``             — can NISAR answer a question here? (``?bbox=&start=&end=``)

The same functions back the agent tools (``app/tools.py``) and so the MCP
server, so every surface returns the same thing.
"""
from __future__ import annotations

import logging

from flask import Blueprint, Response, jsonify, request

from app import auto, drivers, limiter, stories
from app.bundled import cached_bundle
from app.validators import validate_bbox, validate_optional_date

logger = logging.getLogger(__name__)

stories_blueprint = Blueprint('stories', __name__)


def _error(exc, status=400):
    return jsonify({'error': str(exc)}), status


def _story_files():
    return (stories.STORIES_PATH, stories.LANDCHANGE_PATH, auto.PLACES_PATH, auto.STORIES_PATH,
            drivers.SNAPSHOT_PATH)


@stories_blueprint.route('/stories')
@limiter.limit("120 per minute")
@cached_bundle(database=True, sources=_story_files)
def list_stories():
    a = request.args
    try:
        return jsonify(stories.list_stories(
            a.get('theme') or None, since=a.get('since'), until=a.get('until'),
            origin=a.get('origin') or None, sort=a.get('sort') or 'default'))
    except stories.StoryError as exc:
        return _error(exc)


@stories_blueprint.route('/stories/feed')
@limiter.limit("120 per minute")
@cached_bundle(database=True, sources=_story_files)
def story_feed():
    a = request.args
    try:
        return jsonify(stories.story_feed(
            a.get('theme') or None, since=a.get('since'), until=a.get('until'),
            origin=a.get('origin') or None, limit=a.get('limit', 20), offset=a.get('offset', 0)))
    except stories.StoryError as exc:
        return _error(exc)


@stories_blueprint.route('/stories/<slug>')
@limiter.limit("120 per minute")
@cached_bundle(database=True, sources=_story_files)
def get_story(slug):
    try:
        return jsonify(stories.get_story(slug))
    except stories.StoryError as exc:
        return _error(exc, 404)


@stories_blueprint.route('/stories/<slug>/series.csv')
@limiter.limit("60 per minute")
@cached_bundle(database=True)
def story_series_csv(slug):
    try:
        text = stories.series_csv(slug)
    except stories.StoryError as exc:
        return _error(exc, 404)
    return Response(text, mimetype='text/csv', headers={
        'Content-Disposition': f'attachment; filename="nisar-{slug}.csv"',
    })


@stories_blueprint.route('/stories/<slug>/export.geojson')
@limiter.limit("60 per minute")
@cached_bundle(database=True, sources=_story_files)
def story_geojson(slug):
    moment = request.args.get('moment')
    try:
        data = stories.story_geojson(slug, None if moment in (None, '') else moment)
    except stories.StoryError as exc:
        return _error(exc, 404 if 'No story' in str(exc) or 'No bounding box' in str(exc) else 400)
    response = jsonify(data)
    response.mimetype = 'application/geo+json'
    response.headers['Content-Disposition'] = f'attachment; filename="nisar-{slug}.geojson"'
    return response


@stories_blueprint.route('/findings/<slug>')
@limiter.limit("120 per minute")
@cached_bundle(database=True, sources=_story_files)
def get_finding(slug):
    moment = request.args.get('moment')
    try:
        return jsonify(stories.build_finding(slug, None if moment in (None, '') else moment))
    except stories.StoryError as exc:
        status = 404 if 'No story' in str(exc) else 400
        return _error(exc, status)


@stories_blueprint.route('/coverage-check')
@limiter.limit("20 per minute")
def coverage():
    try:
        bbox = validate_bbox(request.args.get('bbox'))
        start, end = stories.default_window(
            validate_optional_date(request.args.get('start'), 'start'),
            validate_optional_date(request.args.get('end'), 'end'),
        )
    except (ValueError, stories.StoryError) as exc:
        return _error(exc)
    result = stories.coverage_check(bbox, start, end)
    return jsonify(result), 503 if result['status'] == 'unavailable' else 200
