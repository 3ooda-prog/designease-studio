import ThemeToggle from "./ThemeToggle";

export default function TopBar({ studio, email, children }: { studio: string; email?: string | null; children?: React.ReactNode }) {
  return (
    <header className="bar">
      <div className="wrap">
        <div className="brand">
          <div className="word">Design<span>Ease</span></div>
          <div className="sep" aria-hidden="true"></div>
          <div className="studio"><b>{studio}</b>Interior design</div>
        </div>
        <div className="proj">
          {children}
          <ThemeToggle />
          {email && (
            <form action="/auth/signout" method="post" className="acct">
              <span>{email}</span>
              <button type="submit" className="linkb">Sign out</button>
            </form>
          )}
        </div>
      </div>
    </header>
  );
}
