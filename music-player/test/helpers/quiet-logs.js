// 테스트 중에는 서버의 일반 로그(console.log: "로그인: me (IP …)" 같은 줄)를 찍지 않는다.
// node --test는 각 테스트 파일의 표준 출력으로 결과를 주고받는데, 거기에 한글 로그가 섞이면 가끔
// "Unable to deserialize cloned data" 오류로 그 파일 전체가 실패한다(Node 22에서 확인, 30번 중 몇 번꼴).
// 오류 로그(console.error)는 표준 오류로 가서 문제가 없으니 그대로 보인다.
// 로그를 보며 디버깅하려면: TEST_LOGS=1 npm test
if (process.env.TEST_LOGS !== '1') console.log = () => {};
