import appIcon from "../assets/icons/gentum-app.svg";

export function Brand() {
  return (
    <span className="brand">
      <img className="brand-mark" src={appIcon} alt="Gentum" />
      <span className="wordmark" aria-hidden="true">Gentum</span>
    </span>
  );
}
