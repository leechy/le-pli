import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { App } from '../../stand/react-app';
import { suite } from '../frameworks/suite';

suite({ page: 'react-test.html', module: 'react-test.ts', render: start => renderToString(createElement(App, { start })) });
