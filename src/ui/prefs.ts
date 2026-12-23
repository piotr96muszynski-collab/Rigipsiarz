// Zapamiętane odpowiedzi użytkownika: na czyich materiałach pracuje i ostatnio wpisana wysokość.
import { useEffect, useState } from 'react';
import { getKV, setKV } from '../storage/db';
import { isMakerPref, type MakerPref } from '../calc/quickChoice';

const MAKER_KEY = 'makerPref';
const HEIGHT_KEY = 'lastHeight';

/** Producent materiałów: undefined = jeszcze nie pytaliśmy, null = trwa odczyt */
export function useMakerPref(): [MakerPref | undefined | null, (m: MakerPref) => void] {
  const [maker, setMaker] = useState<MakerPref | undefined | null>(null);
  useEffect(() => {
    let live = true;
    getKV<unknown>(MAKER_KEY)
      .then((v) => live && setMaker(isMakerPref(v) ? v : undefined))
      .catch(() => live && setMaker(undefined));
    return () => {
      live = false;
    };
  }, []);
  const save = (m: MakerPref) => {
    setMaker(m);
    void setKV(MAKER_KEY, m).catch(() => undefined);
  };
  return [maker, save];
}

/** Ostatnio wpisana wysokość (cm) – kolejne wyliczenie zaczyna od niej zamiast od 2,60 m */
export const loadLastHeight = () =>
  getKV<unknown>(HEIGHT_KEY)
    .then((v) => (typeof v === 'number' && v >= 50 && v <= 1000 ? v : undefined))
    .catch(() => undefined);
export const saveLastHeight = (cm: number) => void setKV(HEIGHT_KEY, cm).catch(() => undefined);
