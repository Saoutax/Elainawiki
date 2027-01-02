import { consola } from 'consola';
import { HTML_PREFIX } from '../config/constants';
import { canAdoptDescription } from './client';
import { type ContentHashMap, diffDeploy, findRetiredHtmlPages, sha256 } from './diff';
import { createReader } from './reader';
import { stateHashes } from './state';

export const auditDeployment = async (
    build: ContentHashMap,
    models: Record<string, 'html'>,
    reader = createReader(),
): Promise<void> => {
    const state = await reader.fetchDeploymentState();
    const hashes = stateHashes(state);
    const { toUpdate, toDelete } = diffDeploy(hashes, build);
    const retiredHtml = new Set(findRetiredHtmlPages(hashes, build));
    const tracked = Object.keys(hashes);
    const titles = [...new Set([...tracked, ...Object.keys(build)])];
    const live = await reader.readPages(titles);
    if ((await reader.fetchDeploymentState()).revision !== state.revision) {
        throw new Error('Deployment manifest changed during audit; retry.');
    }
    const issues: string[] = [];
    const meta = state.deployment;
    if (state.revision === undefined) {
        issues.push('Deployment.json is missing');
    }
    if (meta) {
        consola.info(
            `Last deployment: ${meta.status} at ${meta.timestamp}, commit ${meta.commit}, run ${meta.runId ?? 'local'}`,
        );
        if (meta.status === 'partial') {
            issues.push('Last deployment was partial');
        }
    } else {
        consola.info(
            'No deployment metadata available. Legacy state cannot identify an interrupted run.',
        );
    }
    let matched = 0;
    for (const title of titles) {
        const current = live.get(title);
        const prior = state.pages[title];
        const target = build[title];
        if (prior && !target && title.startsWith(HTML_PREFIX)) {
            consola.info(`[will untrack retired HTML] ${title}`);
            continue;
        }
        if (!current) {
            if (prior) {
                issues.push(`Missing tracked page: ${title}`);
            } else {
                consola.info(`[create] ${title}`);
            }
            continue;
        }
        if (models[title] && models[title] !== current.contentModel) {
            issues.push(`Unexpected content model: ${title}`);
            continue;
        }
        const hash = sha256(current.content.trim());
        if (prior) {
            if (hash !== prior.hash) {
                if (hash === target?.hash) {
                    consola.warn(`[already published, state differs] ${title}`);
                } else {
                    issues.push(`Modified tracked page: ${title}`);
                }
            } else {
                matched++;
                if (prior.revision !== undefined && prior.revision !== current.revision) {
                    consola.warn(`[revision changed, content matches] ${title}`);
                }
            }
        } else if (target) {
            if (hash === target.hash) {
                consola.info(`[already matches] ${title}`);
            } else if (canAdoptDescription(title, target.content, current.contentModel)) {
                consola.warn(
                    `[will adopt existing description] ${title} (revision ${current.revision})`,
                );
            } else {
                issues.push(`Untracked page conflicts with build: ${title}`);
            }
        }
    }
    consola.info(
        `Audit: ${matched}/${tracked.length} tracked pages match, ${toUpdate.length} pending saves, ${toDelete.length} pending deletions${retiredHtml.size ? `, ${retiredHtml.size} retired HTML to untrack` : ''}. No wiki changes made.`,
    );
    if (issues.length) {
        throw new Error(`Audit found ${issues.length} issue(s):\n${issues.join('\n')}`);
    }
};
