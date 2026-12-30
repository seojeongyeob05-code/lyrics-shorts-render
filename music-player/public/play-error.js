// 재생이 실패했을 때 무엇이 문제인지. <audio>는 실패 이유(HTTP 상태)를 알려 주지 않으므로,
// 같은 주소를 1바이트만 다시 받아 본 상태 코드(status, 연결 자체가 안 되면 0)로 안내를 고른다.
export function playErrorInfo(status) {
  if (status === 401) return { action: 'login', message: '로그인이 끝났습니다. 다시 로그인해 주세요.' };
  if (status === 404) return { action: null, message: '이 곡의 음원 파일이 서버에 없습니다. 서버 데이터 폴더의 music 폴더에서 파일이 지워졌거나 옮겨졌을 수 있습니다.' };
  if (status === 0) return { action: null, message: '서버에 연결할 수 없어 재생하지 못했습니다. 인터넷 연결이나 서버가 켜져 있는지 확인해 주세요.' };
  if (status >= 500) return { action: null, message: '서버 오류로 재생하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' };
  return { action: null, message: '이 곡을 재생할 수 없습니다. 브라우저가 지원하지 않는 형식일 수 있습니다.' };
}
