import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEFAULT_MAP_POINT,
  fallbackRoutePoints,
  isValidCoordinatePoint,
  locationAvailabilityMessage,
  shouldRequestForegroundPermission,
  toCoordinatePoint,
} from '../src/services/location-utils.ts';

test('accepts valid map coordinates, including boundary values', () => {
  assert.equal(isValidCoordinatePoint({ latitude: 56.8389, longitude: 60.6057 }), true);
  assert.equal(isValidCoordinatePoint({ latitude: -90, longitude: 180 }), true);
});

test('rejects invalid, missing, and non-finite coordinates', () => {
  assert.equal(isValidCoordinatePoint({ latitude: 91, longitude: 0 }), false);
  assert.equal(isValidCoordinatePoint({ latitude: 0, longitude: -181 }), false);
  assert.equal(isValidCoordinatePoint({ latitude: Number.NaN, longitude: 0 }), false);
  assert.equal(isValidCoordinatePoint({ latitude: 0, longitude: Number.POSITIVE_INFINITY }), false);
  assert.equal(isValidCoordinatePoint({ latitude: '56.8', longitude: '60.6' }), false);
  assert.equal(toCoordinatePoint(null), null);
});

test('map point conversion returns a detached validated value', () => {
  const source = { latitude: 56.8389, longitude: 60.6057, accuracy: 10 };
  assert.deepEqual(toCoordinatePoint(source), { latitude: 56.8389, longitude: 60.6057 });
});

test('reports denied permission and disabled GPS independently', () => {
  assert.equal(locationAvailabilityMessage(false, true), 'Доступ к геопозиции не предоставлен');
  assert.match(locationAvailabilityMessage(true, false) ?? '', /GPS/);
  assert.equal(locationAvailabilityMessage(true, true), null);
});

test('only automatically requests an undetermined permission', () => {
  assert.equal(shouldRequestForegroundPermission('undetermined', true, false), true);
  assert.equal(shouldRequestForegroundPermission('granted', true, true), false);
  assert.equal(shouldRequestForegroundPermission('denied', true, false), false);
  assert.equal(shouldRequestForegroundPermission('denied', true, true), true);
  assert.equal(shouldRequestForegroundPermission('denied', false, true), false);
});

test('map has a valid GPS-independent center and offline route fallback', () => {
  assert.equal(isValidCoordinatePoint(DEFAULT_MAP_POINT), true);
  const destination = { latitude: 56.85, longitude: 60.62 };
  assert.deepEqual(fallbackRoutePoints(DEFAULT_MAP_POINT, destination), [DEFAULT_MAP_POINT, destination]);
  assert.deepEqual(fallbackRoutePoints(DEFAULT_MAP_POINT, { latitude: 200, longitude: 0 }), []);
});
