export function closeCameras(streams) {
  for (const stream of streams) stream?.getTracks().forEach(track => track.stop());
}

export async function openDualCameras(mediaDevices, isCurrent) {
  const sides = ['user', 'environment'];
  const probe = await mediaDevices.getUserMedia({audio: false, video: {facingMode: {ideal: 'environment'}}});
  let devices, known;
  try {
    if (!isCurrent()) return [];
    known = probe.getVideoTracks()[0].getSettings();
    devices = (await mediaDevices.enumerateDevices()).filter(device => device.kind === 'videoinput');
  } finally {
    closeCameras([probe]);
  }

  const front = devices.find(device => /front|selfie|facing user/i.test(device.label));
  const rearDevices = devices.filter(device => /back|rear|environment/i.test(device.label));
  const rear = rearDevices.find(device => /camera 0\b|wide|main/i.test(device.label) && !/ultra|tele/i.test(device.label))
    ?? devices.find(device => known.facingMode === 'environment' && device.deviceId === known.deviceId)
    ?? rearDevices[0];
  const ids = [front?.deviceId, rear?.deviceId];
  let lastError;
  for (const [order, useIds] of [[[1, 0], true], [[0, 1], true], [[1, 0], false]]) {
    const streams = [];
    let complete = false;
    try {
      for (const index of order) {
        if (!isCurrent()) return [];
        const facingMode = sides[index];
        const camera = useIds && ids[index] ? {deviceId: {exact: ids[index]}} : {facingMode: {exact: facingMode}};
        const stream = await mediaDevices.getUserMedia({
          audio: false,
          video: {...camera, width: {ideal: 640}, height: {ideal: 480}, frameRate: {ideal: 12, max: 15}}
        });
        streams[index] = stream;
        if (!isCurrent()) return [];
        const actual = stream.getVideoTracks()[0].getSettings();
        const other = streams[1 - index]?.getVideoTracks()[0].getSettings();
        if ((actual.facingMode && actual.facingMode !== facingMode) ||
            (actual.deviceId && actual.deviceId === other?.deviceId)) {
          throw new Error('Distinct front and rear feeds are required.');
        }
      }
      complete = true;
      return streams;
    } catch (error) {
      if (error.name === 'NotAllowedError') throw error;
      lastError = error;
    } finally {
      if (!complete) closeCameras(streams);
    }
  }
  throw lastError;
}
