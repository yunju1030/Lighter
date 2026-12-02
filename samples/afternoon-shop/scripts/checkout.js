const gift = document.querySelector("#gift-wrap");
const summary = document.querySelector("[data-base-price]");
const giftPrice = document.querySelector("#gift-price");
const total = document.querySelector("#total");
const pay = document.querySelector(".pay");
const won = new Intl.NumberFormat("ko-KR");

function updateTotal() {
  const extra = gift.checked ? Number(gift.dataset.price) : 0;
  const amount = Number(summary.dataset.basePrice) + extra;
  giftPrice.textContent = (extra ? "+" : "") + won.format(extra) + "원";
  total.textContent = won.format(amount) + "원";
  pay.textContent = total.textContent + " 결제하기";
}

gift.addEventListener("change", updateTotal);
updateTotal();
