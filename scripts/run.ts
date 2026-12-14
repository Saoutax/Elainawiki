import process from 'node:process';
import { parseArgs } from 'node:util';
import { build } from './build/build';

const main = async () => {
    const { values } = parseArgs({
        options: {
            mode: { type: 'string' },
            message: { type: 'string' },
            id: { type: 'string' },
            author: { type: 'string' },
        },
    });

    switch (values.mode) {
        case 'build':
            await build();
            break;
        case 'deploy': {
            const { deploy } = await import('./deploy/deploy');
            await deploy(values);
            break;
        }
        default:
            throw new Error('Use --mode=build or --mode=deploy');
    }
};

try {
    await main();
} catch (error) {
    console.error(error);
    process.exitCode = 1;
}
