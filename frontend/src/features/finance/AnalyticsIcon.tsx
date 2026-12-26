import { SvgIcon } from "./SvgIcon";
import { CategoryIcon } from "./CategoryIcon";
import lineIcon from "../../assets/icons/chart-line.svg";
import barIcon from "../../assets/icons/chart-bar.svg";
import pieIcon from "../../assets/icons/chart-pie.svg";
import transferIcon from "../../assets/icons/transfer.svg";
export function AnalyticsIcon({
  name,
  className = "",
}: {
  name: string;
  className?: string;
}) {
  const value = name.toLowerCase();
  const icon = /spent|line|wealth/.test(value) ? lineIcon
    : /income|bar/.test(value) ? barIcon
    : /cash flow|transfer/.test(value) ? transferIcon
    : /pie/.test(value) ? pieIcon
    : null;
  // Keep the existing account/cash consumer while category lists use CategoryIcon directly.
  return icon ? <SvgIcon src={icon} className={className} /> : <CategoryIcon name={name} className={className} />;
}
