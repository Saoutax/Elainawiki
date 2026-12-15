import { mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';

const hasCode = (error: unknown, code: string): boolean =>
    error instanceof Error && 'code' in error && error.code === code;

/** Publish only complete builds. An interrupted promotion keeps its backup in the lock. */
export const publishBuild = async (stagingDir: string, distDir: string): Promise<void> => {
    const lockDir = `${distDir}.lock`;
    const backupDir = join(lockDir, 'previous');

    try {
        await mkdir(lockDir);
    } catch (error) {
        if (!hasCode(error, 'EEXIST')) {
            throw error;
        }
        throw new Error(
            `Build publication is locked: ${lockDir}. If no build is running, inspect and restore ${backupDir} before removing the lock.`,
            { cause: error },
        );
    }

    let keepLock = false;
    try {
        let backedUp = false;
        try {
            await rename(distDir, backupDir);
            backedUp = true;
        } catch (error) {
            if (!hasCode(error, 'ENOENT')) {
                throw error;
            }
        }

        try {
            await rename(stagingDir, distDir);
        } catch (error) {
            if (backedUp) {
                try {
                    await rename(backupDir, distDir);
                } catch (rollbackError) {
                    keepLock = true;
                    throw new AggregateError(
                        [error, rollbackError],
                        `Could not publish or restore the build. The previous build is at ${backupDir}.`,
                        { cause: rollbackError },
                    );
                }
            }
            throw error;
        }
    } finally {
        if (!keepLock) {
            await rm(lockDir, { recursive: true, force: true });
        }
    }
};
