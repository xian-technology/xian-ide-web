import { useCallback, useEffect, useState } from "react";

import { done, failed, type Outcome } from "../lib/outcome";
import * as wallet from "../lib/wallet";

/** The wallet decides which account this site may see; the IDE only mirrors it. */
export function useWallet() {
  const [account, setAccount] = useState<string | null>(null);

  useEffect(() => {
    const follow = ([next]: string[]) => setAccount(next ?? null);
    let stopFollowing = () => {};
    const attach = () => {
      stopFollowing();
      stopFollowing = wallet.onAccountsChanged(follow);
      if (wallet.isWalletAvailable()) void wallet.getAccounts().then(follow, () => {});
    };
    attach();
    const stopWaiting = wallet.onWalletArrived(attach);
    return () => { stopWaiting(); stopFollowing(); };
  }, []);

  /** Ends without an account when the user closes the question which wallet to use. */
  const connect = useCallback(async (): Promise<Outcome<string | null>> => {
    try {
      const [next] = await wallet.connect();
      if (!next) return failed("The wallet shared no account. Unlock it and try again.");
      setAccount(next);
      return done(next);
    } catch (error) {
      return error instanceof wallet.ConnectionClosedError ? done(null) : failed(error);
    }
  }, []);

  const disconnect = useCallback(() => {
    setAccount(null);
    void wallet.disconnect().catch(() => {});
  }, []);

  return { account, connect, disconnect };
}
