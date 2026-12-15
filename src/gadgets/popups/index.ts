import { runPopups } from './modules/init';
import { shouldBailDuplicateLoad } from './modules/state';

$(() => {
    if (shouldBailDuplicateLoad()) {
        return;
    }
    runPopups();
});
