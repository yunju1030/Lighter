import styles from "./projection-handoff.module.css";

export function ProjectWait({ message }: { message: string }) {
  return <main className={styles.waitPage}>
    <div className={styles.receipt} role="status" data-project-wait="">
      <span className={styles.signal} aria-hidden="true" />
      <span>{message}</span>
    </div>
  </main>;
}
