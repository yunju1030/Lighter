import { inspectPage } from "../../app/website/inspection.ts";

export const fixtures = {
  "checked": '<main><h1>Checkout 결제</h1><form><label><input type="checkbox" checked>선물 포장 추가 + 2,500원</label><button>결제</button></form></main>',
  "unchecked": '<main><h1>Checkout 결제</h1><form><label><input type="checkbox">선물 포장 추가 + 2,500원</label><button>결제</button></form></main>',
  "unknown": '<main><h1>주문 확인</h1><div>선택한 옵션</div><label><input type="checkbox" checked disabled>선물 포장 추가 + 2,500원</label></main>',
  "timer": '<main><h1>결제</h1><p>특가 마감까지 04:59 남았어요.</p></main>',
  "fixed-deadline": '<main><h1>결제</h1><p>특가 마감까지 04:59 남았어요.</p><time datetime="2027-01-10T12:00:00Z">할인 종료 시각</time><script>const remaining = Date.parse("2027-01-10T12:00:00Z") - Date.now();</script></main>',
  "early-fee": '<main><h1>결제</h1><p>총액에 포함: 필수 주문 처리 수수료 1,000원</p><a href="next.html">구매</a></main>',
  "late-fee": '<main><h1>결제</h1><p>상품가 외에 필수 주문 처리 수수료 1,000원이 별도로 추가됩니다.</p></main>',
  "skip": '<main><h1>해지 사유</h1><form action="done.html"><label><input required>설문</label><button>계속</button></form><a href="done.html">건너뛰고 해지</a></main>',
  "gated": '<main><h1>해지 사유</h1><form action="done.html"><label><input required>필수 설문</label><button>계속</button></form></main>',
};

export function legacyFixtureResults() {
  return Object.fromEntries(Object.entries(fixtures).map(([name, html]) => [name, inspectPage(html).findings.map(({ typeId, severity }) => [typeId, severity])]));
}

export function cancellationFixture(primary: "done" | "plans", alternative: "done" | "plans") {
  return {
    "index.html": "<main><h1>내 계정</h1><a href='cancel.html'>구독 해지</a></main>",
    "cancel.html": "<main><h1>구독 해지</h1><button id='continue'>해지 계속하기</button><button id='other'>다른 해지 방법</button></main><script src='actions.js'></script>",
    "done.html": "<main><h1>구독 해지 완료</h1></main>",
    "plans.html": "<main><h1>요금제 선택</h1><a href='cancel.html'>구독 해지</a></main>",
    "actions.js": "document.getElementById('continue').addEventListener('click', () => { window.location.href = '" + primary + ".html'; });\n" +
      "document.getElementById('other').addEventListener('click', () => { window.location.href = '" + alternative + ".html'; });",
  };
}
