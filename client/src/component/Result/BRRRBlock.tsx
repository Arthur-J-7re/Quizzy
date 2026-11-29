import "./result.css"

import FavoriteRounded from "@mui/icons-material/FavoriteRounded";
export function BRRRBlock({key, name,lp,success,isYou}: {key : string,name: string, lp: number, success: boolean, isYou : boolean} ) {
  return (
    <div key={`${key}`} className={`BRRR-Block ${success ? "BRRR-Truth" : "BRRR-Wrong"} ${isYou ? "BRRR-Ontop":""}`}>
      <p className="BRRR-name">{name}</p>
      <div className="BRRR-lp">
        {Array.from({ length: lp }).map((_, i) => (
          <FavoriteRounded key={i} fontSize="inherit" style={{ color: "#ef4444" }} />
        ))}
      </div>
    </div>
  );
}
