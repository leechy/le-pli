// The book on the home page: how le-pli came to be, told by its author in the first person.
// It is one flow of text and pictures. The page cuts it to fit the book's pages, whatever their size, so the
// number of pages is not fixed and nothing here says where a page ends.
// The author's own words, as first told, are in story-notes.ru.md beside this file.
import type { Locale } from '../i18n';

export type StoryBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  /**
   * A picture from site/public/story/. `ratio` is its width over its height, so its place is known before it
   * loads. `share` is how much of the height a page has for text it may take, at most (1: the whole page).
   */
  | { kind: 'figure'; src: string; alt: string; caption?: string; ratio: number; share: number };

const figure = (name: string, ratio: number, share: number, alt: string, caption?: string): StoryBlock => ({
  kind: 'figure',
  src: `/story/${name}`,
  alt,
  ratio,
  share,
  ...(caption ? { caption } : {}),
});
const h = (text: string): StoryBlock => ({ kind: 'heading', text });
const p = (text: string): StoryBlock => ({ kind: 'paragraph', text });

// How much of a page each picture takes is set picture by picture, in the calls below. The first is sized to sit
// on the first page under the heading and two paragraphs.
const WIDE = 4 / 3;
/** The author's sketch: a photograph of a notebook page, taller than wide. */
const SKETCH = 1450 / 1880;

export const story: Record<Locale, StoryBlock[]> = {
  en: [
    h('A queue, two phones'),
    p('It was the middle of November 2026. The iPhone Duo had just come out, and the whole internet was full of clips from GTA VI and its impossibly real world.'),
    p('I was waiting in a queue at my mobile operator’s shop. On two tables, exactly facing each other, lay a Samsung Fold 8 and an iPhone Duo. Whoever arranged the room had made it perfect for comparing them. So I did.'),
    figure('phones.svg', WIDE, 0.33, 'Two folding phones lying open on two tables, facing each other'),
    p('I opened them and closed them. I looked at how things fit at each width. What struck me most were the book apps: unfolded, both phones look like little books, and turning a page the natural way simply has to be there.'),
    p('On the iPhone the page curl was on. On the Samsung its “3D effect” was off, and the comparison went Apple’s way. But even there a turning page looked like an effect, not like handling paper.'),
    p('GTA VI on every screen, and a two-thousand-euro phone cannot turn a page properly. That was when I decided to take the question seriously. Together with Claude, of course.'),

    h('The same curl as everyone’s'),
    p('I told Claude what I was after and asked for the best, most natural page turn it could make. We talked for a long time about what a browser can do. We looked at what others had built. We tried HTML-in-Canvas, which had officially shipped in Chrome only a couple of weeks before, and worked out what to use where it is missing.'),
    p('Then I asked for a first version. And I got exactly the curl that every other library has.'),
    figure('curl.svg', WIDE, 0.44, 'A page with its corner rolled over, the way every page-flip effect does it'),

    h('How fingers really work'),
    p('So I started explaining how human fingers actually turn a page, and how the paper bends under them.'),
    p('Fingers slide. They are not glued to the sheet, trying to tear it off.'),
    p('Take a page by its edge and it does roll over itself, as it does in every other library. But push it from the middle of the sheet and it rises in a hump. I drew it by hand and sent Claude a photo.'),
    figure('sketch.jpg', SKETCH, 1, 'A hand-drawn side view in six steps: a finger pushes a sheet towards the spine, the sheet rises in a hump, bends over the finger and is carried across', 'The drawing I sent: the sheet from the side, the spine in the middle, a finger.'),

    h('Less, please'),
    p('After that came a great deal of testing and turning, on a computer, on phones, on tablets.'),
    figure('devices.svg', WIDE, 0.38, 'A laptop, a tablet and a phone, each showing an open book'),
    p('The awful part is this: the more pages you turn, the less you want effects. You want every page to behave the same, and to do what you expected.'),

    h('What a book is made of'),
    p('Along the way I learned a lot about books. About spines, covers and endpapers. About shadows and perspective. About how dense paper is and how springy, and about light.'),
    figure('anatomy.svg', WIDE, 0.42, 'An open hard-bound book seen from above: two boards, a spine, an endpaper and the block of pages'),
    p('All of it went into this. A month and a half later, here it is.'),
    p('Turn the page.'),
  ],
  ru: [
    h('Очередь и два телефона'),
    p('Это было в середине ноября 2026 года. Только что вышел iPhone Duo, а вся сеть была заполнена роликами про невозможно реалистичный мир GTA VI.'),
    p('Я ждал в очереди в офисе мобильного оператора. На двух столах, ровно друг против друга, лежали Samsung Fold 8 и iPhone Duo. Тот, кто обставлял зал, не мог придумать лучшего способа их сравнить. Я и начал сравнивать.'),
    figure('phones.svg', WIDE, 0.33, 'Два раскрытых складных телефона на двух столах, друг напротив друга'),
    p('Открывал и закрывал. Смотрел, как всё помещается на разной ширине. Сильнее всего меня зацепили читалки: в раскрытом виде оба телефона похожи на книжки, и естественное перелистывание страниц там просто обязано быть.'),
    p('На iPhone загиб страницы был включён. На Samsung их «3D-эффект» был выключен, и сравнение вышло в пользу Apple. Но даже там переворот страницы выглядел как эффект, а не как работа с бумагой.'),
    p('На дворе GTA VI, а телефон за две тысячи евро не может нормально перевернуть страницу. Тут я и решил заняться этим всерьёз. Вместе с Claude, конечно.'),

    h('Тот же загиб, что у всех'),
    p('Я рассказал Claude, чего хочу, и попросил сделать перелистывание как можно лучше и естественнее. Мы долго обсуждали, что умеет браузер. Смотрели, что сделали другие. Проверяли HTML-in-Canvas, который официально вышел в Chrome всего пару недель назад, и чем его заменить там, где его нет.'),
    p('Потом я попросил собрать пробную версию. И получил ровно тот же загиб, что был и есть у всех остальных библиотек.'),
    figure('curl.svg', WIDE, 0.44, 'Страница с закрученным уголком, как в любом эффекте перелистывания'),

    h('Как на самом деле работают пальцы'),
    p('Тогда я стал объяснять, как человеческие пальцы на самом деле листают страницу и как под ними гнётся бумага.'),
    p('Пальцы скользят. Они не приклеены к листу намертво в попытке его оторвать.'),
    p('Если взять страницу за край, она и правда закручивается, как в других листалках. Но если толкать её с середины листа, она встаёт горбиком. Я нарисовал это от руки и отправил Claude фотографию.'),
    figure('sketch.jpg', SKETCH, 1, 'Набросок от руки, вид сбоку, шесть шагов: палец толкает лист к корешку, лист встаёт горбиком, перегибается через палец, и палец переносит его', 'Тот самый рисунок: лист сбоку, корешок посередине, палец.'),

    h('Поменьше, пожалуйста'),
    p('Дальше было очень много проверок и листания: на компьютере, на телефонах, на планшетах.'),
    figure('devices.svg', WIDE, 0.38, 'Ноутбук, планшет и телефон, на каждом раскрытая книга'),
    p('Самое ужасное вот в чём: чем больше листаешь, тем меньше хочется эффектов. Хочется, чтобы каждая страница вела себя одинаково и делала то, чего от неё ждёшь.'),

    h('Из чего сделана книга'),
    p('По дороге я сам многое узнал о книгах. О корешках, обложках и форзацах. О тенях и перспективе. О плотности и упругости бумаги, и о свете.'),
    figure('anatomy.svg', WIDE, 0.42, 'Раскрытая книга в твёрдом переплёте, вид сверху: две доски, корешок, форзац и книжный блок'),
    p('Всё это ушло сюда. Полтора месяца спустя — вот она.'),
    p('Переверните страницу.'),
  ],
};
