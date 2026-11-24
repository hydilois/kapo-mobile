import { useState } from "react";
import { Image } from "expo-image";

const FALLBACK = require("../../../assets/brand/logo-icon.png");

// Image distante (photo d'annonce, ville, catégorie, avatar) avec repli.
// Sans source, ou si le chargement échoue (Storage indisponible, URL morte),
// affiche le logo Kapo centré, comme pour une annonce sans photo, ou
// `fallback` s'il est fourni (initiales d'un avatar). Une nouvelle source
// réessaie d'elle-même. Pendant de KapoImage sur le site.
export default function RemoteImage({ source, fallback, contentFit = "cover", onError, ...props }) {
  const key = source && typeof source === "object" ? source.uri : source;
  const [failedKey, setFailedKey] = useState(null);
  const broken = !source || (failedKey !== null && failedKey === key);

  if (broken && fallback !== undefined) return fallback;
  return (
    <Image
      {...props}
      source={broken ? FALLBACK : source}
      contentFit={broken ? "contain" : contentFit}
      onError={(e) => {
        setFailedKey(key);
        onError?.(e);
      }}
    />
  );
}
