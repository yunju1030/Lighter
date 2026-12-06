import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LandingHeader } from "../intro/landing-header";
import checkoutReview from "../../public/about/checkout-review.webp";
import styles from "./about.module.css";

export const metadata: Metadata = {
  title: "서비스 소개 · Lighter",
  description: "디자인을 불러와 다크패턴이 발견된 위치와 판단 근거를 살펴보고, 수정 전후를 비교하세요.",
};

export default function AboutPage() {
  return (
    <div className={styles.page}>
      <LandingHeader current="about" />
      <main className={styles.content}>
        <section className={styles.intro} aria-labelledby="about-title">
          <div className={styles.story}>
            <h1 id="about-title">이 유료 옵션은<br />누가 선택했을까요?</h1>
            <p>선물 포장이 미리 체크돼 있다면, 고른 적 없는 옵션도 결제 금액에 포함돼요. Lighter는 화면과 이용 흐름에서 이런 다크패턴을 찾아 근거와 개선 방법을 보여줘요.</p>
            <Link className={styles.caseLink} href="/library/3">
              라이브러리에서 이 유형 보기 <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <figure className={styles.example}>
            <div className={styles.imageFrame}>
              <Image src={checkoutReview} alt="Lighter 검토 캔버스의 결제 화면에서 미리 선택된 유료 옵션에 발견 마커가 표시된 모습"
                sizes="(max-width: 800px) 92vw, (max-width: 1440px) 56vw, 715px" />
            </div>
            <figcaption>검토 캔버스에서 발견한 유료 옵션 사전 선택</figcaption>
          </figure>
        </section>

        <section className={styles.process} aria-labelledby="process-title">
          <h2 id="process-title">Lighter로 검토하는 과정</h2>
          <ol className={styles.steps}>
            <li>
              <h3>디자인 가져오기</h3>
              <p>웹 프로젝트의 ZIP 파일을 올리거나 Figma를 연결해 검토할 프레임을 가져와요.</p>
            </li>
            <li>
              <h3>발견한 위치 확인하기</h3>
              <p>캔버스의 마커를 열어 어떤 선택이 영향을 받는지, 어떤 근거로 표시됐는지 살펴봐요.</p>
            </li>
            <li>
              <h3>수정 전후 비교하기</h3>
              <p>ZIP 프로젝트에서 수정안이 제공되면 변경 전후를 비교하고 작업본에 적용해요.</p>
            </li>
          </ol>
        </section>
      </main>
    </div>
  );
}
