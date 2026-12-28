import type { ObsidianStatus } from '@/api/obsidian-source';

/**
 * What the connection in Fokus says about this vault, or null when it was disconnected
 * there. Asked before every pull, so a change reaches a running plugin.
 */
export function connectionState(
  status: ObsidianStatus,
  vaultId: string,
): { folderMappings: Record<string, string>; syncTags: boolean } | null {
  const vault = status.vaults.find((v) => v.vaultId === vaultId);
  if (!status.connected || !vault) return null;
  return { folderMappings: vault.folderMappings ?? {}, syncTags: status.syncTags !== false };
}

/** Runs `announce` the first time, and again only after `reset`. */
export function once(announce: () => void): { fire: () => void; reset: () => void } {
  let done = false;
  return {
    fire: () => {
      if (!done) announce();
      done = true;
    },
    reset: () => {
      done = false;
    },
  };
}
