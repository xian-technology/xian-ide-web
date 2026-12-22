import { useCallback, useEffect, useState } from "react";

import { done, failed, type Outcome } from "../lib/outcome";
import * as wallet from "../lib/wallet";

export function useWallet() {
  const [account, setAccount] = useState<string | null>(null);
  const connected = account !== null;

  useEffect(() => {
    if (connected) return wallet.onAccountsChanged(([next]) => setAccount(next ?? null));
  }, [connected]);

  const connect = useCallback(async (): Promise<Outcome<string>> => {
    try {
      const [next] = await wallet.connect();
      if (!next) return failed("The wallet shared no account. Unlock it and try again.");
      setAccount(next);
      return done(next);
    } catch (error) {
      return failed(error);
    }
  }, []);

  const disconnect = useCallback(() => setAccount(null), []);

  return { account, connect, disconnect };
}
