#!/usr/bin/env bash
# Runs the scripted playthroughs of all five situations and checks each one ends as expected.
# Usage: bash memory-game/tests/run.sh            (playthroughs only)
#        bash memory-game/tests/run.sh --monkey 8 (also 8 randomized runs)
set -u
cd "$(dirname "$0")"
mkdir -p out
node playthrough.js > out/playthrough.log 2>&1
status=0
check() { if grep -qE "$1" out/playthrough.log; then echo "ok    $2"; else echo "FAIL  $2"; status=1; fi; }
check "L1:  지갑을 되찾았다" "상황 1: 지갑 되찾기"
check "L2 good  할머니가 활짝 웃었다" "상황 2: 올바른 주문"
check "L2 mug  할머니가 고개를 갸웃했다" "상황 2: for here 실패 처리"
check "L3 \\{ locker.*택배를 찾았다" "상황 3: 보관함"
check "L3big  택배를 찾았다" "상황 3: 너무 큰 택배"
if grep -q "L3big mistakes.*MAIL ROOM에 들어감" out/playthrough.log; then echo "FAIL  상황 3 변형: 우편물실 중복 기록"; status=1; else echo "ok    상황 3 변형: 같은 원인을 한 번만 기록"; fi
check "방문객이 무사히 길을 찾았다" "상황 4: 길 안내"
check "L3locker1go: \\*click\\* Locker" "상황 3: 보관함 번호·비밀번호 한 번에"
check "L3onego: Apartment .*Please sign here" "상황 3 변형: 택배와 호수를 한 번에 말하기"
check "L3patrol: A big package\\? Yes, it's in my office" "상황 3 변형: 순찰 중 경비원이 택배 위치 안내"
check "청소부가 바로 고치러 갔다" "상황 5: 고장 신고"
check "L5rooms mistakes: 0 " "상황 5: 방 구경은 실수가 아님"
check "phone hscroll false" "휴대폰 폭 가로 넘침 없음"
if grep -E "pageerror|errors \[ ['\"]" out/playthrough.log >/dev/null; then echo "FAIL  페이지 오류가 기록됨"; status=1; else echo "ok    페이지 오류 없음"; fi
node story.js > out/story.log 2>&1
if grep -q "story grandma: Oh, you found your wallet" out/story.log && ! grep -q "list grandma: Oh, you found" out/story.log; then echo "ok    이야기 잇기: 할머니가 앞 상황을 기억함"; else echo "FAIL  앞 상황 기억 (out/story.log)"; status=1; fi
if grep -q "now level 2 | first sys: 지갑을 주머니에" out/story.log && grep -q "errors \[\]" out/story.log; then echo "ok    이야기 잇기: 상황 1 → 2"; else echo "FAIL  이야기 잇기 (out/story.log)"; status=1; fi
node afternoon.js > out/afternoon.log 2>&1
if grep -q "after win L6: summary=false" out/afternoon.log && grep -q "after win L7: summary=true" out/afternoon.log && grep -q "처음 직접 써서 통한 단어 2개: wallet" out/afternoon.log && grep -q "errors \[\]" out/afternoon.log; then echo "ok    오후 기록: 상황 1~6을 이어서 마치면 표시"; else echo "FAIL  오후 기록 (out/afternoon.log)"; status=1; fi
node phrases.js > out/phrases.log 2>&1
if grep -q "FAIL" out/phrases.log || ! grep -q "phrases:" out/phrases.log; then echo "FAIL  자연스러운 표현 이해 (out/phrases.log)"; status=1; else echo "ok    자연스러운 표현 이해: $(grep -o "phrases: [0-9/]*" out/phrases.log)"; fi
node unheard.js > out/unheard.log 2>&1
if grep -q 'stored: \[{"t":"blorp the zingle","who":"guard","lv":1}\]' out/unheard.log && grep -q "after clear: \[\]" out/unheard.log; then echo "ok    못 알아들은 말 기록(한국어·통한 말은 제외)"; else echo "FAIL  못 알아들은 말 기록 (out/unheard.log)"; status=1; fi
node news.js > out/news.log 2>&1
if grep -q "before: true" out/news.log && grep -q "after reload: false" out/news.log && grep -q "errors \[\]" out/news.log; then echo "ok    새 소식: 안 본 소식 표시 후 열면 사라짐"; else echo "FAIL  새 소식 (out/news.log)"; status=1; fi
node hints.js > out/hints.log 2>&1
if grep -q "loop 2: null" out/hints.log && grep -q "loop 3: 💡" out/hints.log && grep -q "loop 5: 💡 5회차 힌트방향은" out/hints.log; then echo "ok    힌트 사다리: 3회차·5회차"; else echo "FAIL  힌트 사다리 (out/hints.log)"; status=1; fi
node daily.js > out/daily.log 2>&1
if grep -q "after: 오늘의 말하기 도전 (3/3).*연속 5일 · 오늘 완료" out/daily.log && grep -q "errors \[\]" out/daily.log; then echo "ok    오늘의 말하기 도전과 연속 일수"; else echo "FAIL  오늘의 말하기 도전 (out/daily.log)"; status=1; fi
node phonestart.js > out/phonestart.log 2>&1
if [ "$(grep -c "typing=false padOnMap=true labels=상황,도감,소식" out/phonestart.log)" = "2" ]; then echo "ok    휴대폰: 상황 시작 시 지도·이동 버튼 정상"; else echo "FAIL  휴대폰 시작 화면 (out/phonestart.log)"; status=1; fi
node small.js > out/small.log 2>&1
if [ "$(grep -c '"over":\[\],"hs":false' out/small.log)" = "7" ] && grep -q "nextStory visible: true" out/small.log && grep -q "errors \[\]" out/small.log; then echo "ok    작은 휴대폰(360×640): 화면 7곳 넘침 없음"; else echo "FAIL  작은 휴대폰 화면 (out/small.log)"; status=1; fi
node word.js > out/word.log 2>&1
if grep -q "word: 📱 color = 색깔 cost 60" out/word.log && grep -q "known color: true" out/word.log; then echo "ok    단어 하나 번역(모르는 단어만, 1분)"; else echo "FAIL  단어 하나 번역 (out/word.log)"; status=1; fi
node trcount.js > out/trcount.log 2>&1
if grep -q "none: 번역기 없이 해냈어요" out/trcount.log && grep -q "word: .*단어만 찾아서 해냈어요" out/trcount.log && grep -q "full: 번역기: 전체 1번 · 단어 하나 1번$" out/trcount.log; then echo "ok    성공 화면의 번역기 사용 횟수"; else echo "FAIL  번역기 사용 횟수 (out/trcount.log)"; status=1; fi
node notr.js > out/notr.log 2>&1
if grep -q "with translator: .*실수 0번$" out/notr.log && grep -q "without translator: .*번역기 없이 해결 ✓" out/notr.log && grep -q "kept after later use: .*번역기 없이 해결 ✓" out/notr.log; then echo "ok    번역기 없이 해결 기록"; else echo "FAIL  번역기 없이 해결 기록 (out/notr.log)"; status=1; fi
node speak.js > out/speak.log 2>&1
if grep -q "first: 말 2번 · 몸짓 1번 (말로 67%)$" out/speak.log && grep -q "second: .*지난 최고 67%보다" out/speak.log && grep -q "third: .*몸짓 없이 영어로만" out/speak.log && grep -q "card: .*말로 최고 100%" out/speak.log && grep -q "errors \[\]" out/speak.log; then echo "ok    성공 화면: 말·몸짓 비율과 칭찬"; else echo "FAIL  말·몸짓 비율 (out/speak.log)"; status=1; fi
node elevator.js > out/elevator.log 2>&1
if grep -q "before call: 아직 아무도" out/elevator.log && grep -q "gesture: 인터폰 너머" out/elevator.log && grep -q "wrong floor: .*technician went to floor" out/elevator.log && grep -q "win: *엘리베이터에서 무사히 구조됐다" out/elevator.log && grep -q "sfx: clunk,buzz,chime" out/elevator.log && grep -q "errors \[\]" out/elevator.log; then echo "ok    상황 6: 멈춘 엘리베이터(몸짓 없이 인터폰)"; else echo "FAIL  상황 6: 멈춘 엘리베이터 (out/elevator.log)"; status=1; fi
node liftphrases.js > out/liftphrases.log 2>&1
if grep -q "FAIL" out/liftphrases.log || ! grep -q "elevator phrases:" out/liftphrases.log || ! grep -q "errors \[\]" out/liftphrases.log; then echo "FAIL  상황 6 표현 이해 (out/liftphrases.log)"; status=1; else echo "ok    상황 6 표현 이해: $(grep -o "elevator phrases: [0-9/]*" out/liftphrases.log)"; fi
node reducedreview.js > out/reducedreview.log 2>&1
if grep -q "title: 지난 줄임말 복습 1/2" out/reducedreview.log && grep -q "word: whatcha want" out/reducedreview.log && grep -q "fb: 맞았어요!" out/reducedreview.log && grep -q "second: kinda" out/reducedreview.log && grep -q "fb2: 정답은 \"kind of\"" out/reducedreview.log && grep -q "saved: 1,0,true" out/reducedreview.log && grep -q "errors \[\]" out/reducedreview.log; then echo "ok    들은 줄임말 복습 퀴즈"; else echo "FAIL  줄임말 복습 (out/reducedreview.log)"; status=1; fi
node timephrases.js > out/timephrases.log 2>&1
if grep -q "times 35/35" out/timephrases.log && grep -q "errors \[\]" out/timephrases.log; then echo "ok    시간 표현 35가지 (상황 7 준비)"; else echo "FAIL  시간 표현 (out/timephrases.log)"; status=1; fi
node clinic.js > out/clinic.log 2>&1
if grep -q "before call: 아직 전화를" out/clinic.log && grep -q "call: Smile Dental" out/clinic.log && grep -q "name: Thanks, Minji Kim" out/clinic.log && grep -q "wrong day: Hmm, I.m sorry" out/clinic.log && grep -q "pick: Perfect" out/clinic.log && grep -q "win:  *치과 예약을 옮겼다" out/clinic.log && grep -q "want2: Thanks, Jun" out/clinic.log && grep -q "win2:  *치과 예약을 옮겼다" out/clinic.log && grep -q "half: .* (in the afternoon|in the morning), on" out/clinic.log -E && grep -q "half yes: Perfect" out/clinic.log && grep -q "win3:  *치과 예약을 옮겼다" out/clinic.log && grep -q "errors \[\]" out/clinic.log; then echo "ok    상황 7: 전화로 치과 예약 옮기기"; else echo "FAIL  상황 7 (out/clinic.log)"; status=1; fi
node usedreview.js > out/usedreview.log 2>&1
if grep -q "used: true due later: true" out/usedreview.log && grep -q "review after reload: false" out/usedreview.log && grep -q "errors \[\]" out/usedreview.log; then echo "ok    직접 쓴 단어는 다음 날 복습"; else echo "FAIL  쓴 단어 복습 시점 (out/usedreview.log)"; status=1; fi
node static.js > out/static.log 2>&1
if ! grep -q "loop 1: .*kssh" out/static.log && grep -q "loop 2: .*…kssh…" out/static.log && grep -q "tip: true" out/static.log && grep -q "pardon: (The static clears" out/static.log && grep -q "barista casual: .*Whatcha want" out/static.log && grep -q "barista tip: true" out/static.log && grep -q "journal reduced: .*whatcha want = what do you want" out/static.log && grep -q "barista pardon: (Slower, word by word.) .*What would you like" out/static.log && ! grep -q "pardon: .*kssh" out/static.log && grep -q "errors \[\]" out/static.log; then echo "ok    회차별 듣기 난이도: 인터폰 잡음(2회차)·카페 줄임말(3회차)과 Pardon?"; else echo "FAIL  인터폰 잡음 (out/static.log)"; status=1; fi
node asktip.js > out/asktip.log 2>&1
if grep -q "after first tilt: 1" out/asktip.log && grep -q "after second tilt: 1" out/asktip.log && grep -q "gesture phrases not understood: \[\]" out/asktip.log && grep -q "broken tips: 1" out/asktip.log && grep -q "errors \[\]" out/asktip.log; then echo "ok    갸웃하기 → 말로 묻는 표현 안내(회차당 한 번)"; else echo "FAIL  갸웃하기 표현 안내 (out/asktip.log)"; status=1; fi
if grep -q "progress: 번역기 없이 해결 1/7" out/notr.log && grep -q "start badge: 🏅" out/notr.log && grep -q "errors \[\]" out/notr.log; then echo "ok    모든 상황 번역기 없이 해결 배지"; else echo "FAIL  모든 상황 번역기 없이 해결 배지 (out/notr.log)"; status=1; fi
if [ "${1:-}" = "--monkey" ]; then
  node monkey.js "${2:-8}" > out/monkey.log 2>&1
  if sed -n '/UNIQUE ERRORS:/,$p' out/monkey.log | grep -q "x "; then echo "FAIL  몽키 테스트 오류 (out/monkey.log)"; status=1; else echo "ok    몽키 테스트 ${2:-8}판 오류 없음"; fi
fi
exit $status
