import test from 'node:test';
import assert from 'node:assert/strict';
import {closeCameras, openDualCameras} from '../src/cameras.js';

function mockCameras(open) {
  const tracks = [];
  const requests = [];
  return {
    tracks,
    requests,
    media: {
      enumerateDevices: async () => [
        {kind: 'videoinput', label: 'Front Camera', deviceId: 'user'},
        {kind: 'videoinput', label: 'Back Camera 0', deviceId: 'environment'}
      ],
      async getUserMedia({video}) {
        const side = video.deviceId?.exact ?? video.facingMode.exact ?? video.facingMode.ideal;
        requests.push(side);
        const actual = open(side, requests.length);
        const track = {
          stopped: false,
          stop() { this.stopped = true; },
          getSettings() { return {deviceId: actual, facingMode: actual}; }
        };
        tracks.push(track);
        return {getTracks: () => [track], getVideoTracks: () => [track]};
      }
    }
  };
}

test('dual capture retries camera order and releases the probe and failed pair', async () => {
  const {media, tracks, requests} = mockCameras((side, request) => request === 3 ? 'environment' : side);
  const pair = await openDualCameras(media, () => true);

  assert.deepEqual(requests, ['environment', 'environment', 'user', 'user', 'environment']);
  assert.deepEqual(pair.map(stream => stream.getVideoTracks()[0].getSettings().deviceId), ['user', 'environment']);
  assert.deepEqual(tracks.map(track => track.stopped), [true, true, true, false, false]);
  closeCameras(pair);
  assert.ok(tracks.every(track => track.stopped));
});

test('cancelling while a camera opens releases the acquired stream', async () => {
  let current = true;
  const {media, tracks} = mockCameras((side, request) => {
    if (request === 2) current = false;
    return side;
  });

  assert.deepEqual(await openDualCameras(media, () => current), []);
  assert.equal(tracks.length, 2);
  assert.ok(tracks.every(track => track.stopped));
});
