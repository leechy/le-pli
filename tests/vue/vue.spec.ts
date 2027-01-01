import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { App } from '../../stand/vue-app';
import { suite } from '../frameworks/suite';

suite({ page: 'vue-test.html', module: 'vue-test.ts', render: start => renderToString(createSSRApp(App, { start })) });
