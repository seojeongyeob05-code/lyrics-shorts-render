// 연달아 바뀌는 값을 서버에 저장할 때: 한 번에 요청 하나만 보내고, 기다리는 동안 들어온 값은
// 마지막 것 하나만 이어서 보낸다. 요청이 뒤섞여 도착해 옛 값이 저장되는 일을 막는다.
// 실패하면 기다리던 값은 버리고 onError를 부른다.
export function latestOnly(save, onError) {
  let pending = null;
  let running = null;
  return function push(value) {
    pending = { value };
    if (running) return running;
    running = (async () => {
      try {
        while (pending) {
          const { value: next } = pending;
          pending = null;
          await save(next);
        }
      } catch (err) {
        pending = null;
        await onError(err);
      } finally {
        running = null;
      }
    })();
    return running;
  };
}
