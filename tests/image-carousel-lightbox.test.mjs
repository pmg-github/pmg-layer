import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";
import { compileScript, parse } from "@vue/compiler-sfc";
import ts from "typescript";
import * as vue from "vue";

const require = createRequire(import.meta.url);
const source = readFileSync(
  new URL("../app/components/blocks/ImageCarousel.vue", import.meta.url),
  "utf8",
);
const { descriptor, errors } = parse(source);
assert.deepEqual(errors, []);
const compiled = compileScript(descriptor, {
  id: "image-carousel-test",
  inlineTemplate: true,
});
const code = ts.transpileModule(compiled.content, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
}).outputText;

const opened = [];
let lightboxImages;
const Lightbox = vue.defineComponent({
  props: ["images"],
  setup(props, { expose }) {
    lightboxImages = props.images;
    expose({ open: (index) => opened.push(index) });
    return () => null;
  },
});
const slotComponent = vue.defineComponent({
  setup(_, { slots }) {
    return () => vue.h("div", slots.default?.());
  },
});
const MediaFrame = vue.defineComponent({
  props: ["empty"],
  setup(props, { slots }) {
    return () =>
      vue.h("div", props.empty ? slots.empty?.() : slots.default?.());
  },
});
const empty = vue.defineComponent({ render: () => null });
const imports = {
  "./ContentLightbox.vue": Lightbox,
  "./shared/MediaFrame.vue": MediaFrame,
  "./shared/MediaPlaceholder.vue": empty,
  "./shared/BlockHeading.vue": empty,
  "../../utils/blockPadding": { blockPaddingStyle: () => ({}) },
  "../../utils/buttonColor": { linkButtonStyle: () => ({}) },
  "../../composables/useInlineBlock": {
    useInlineBlock: (props) => ({
      model: props,
      setField: () => {},
      update: () => {},
    }),
  },
  "../block-editor": Object.fromEntries(
    [
      "BlocksSharedBlockSettings",
      "BlocksSharedHeaderAlignment",
      "BlocksSharedCardAlignment",
      "PaddingHandles",
      "BlocksSharedEditableLinks",
      "BlocksSharedEditableText",
      "BlocksSharedImageManager",
      "BlocksSharedSelectionFrame",
    ].map((name) => [name, empty]),
  ),
  "swiper/vue": { Swiper: slotComponent, SwiperSlide: slotComponent },
  "swiper/modules": { Navigation: {}, Autoplay: {} },
  "swiper/css": {},
  "swiper/css/navigation": {},
};
const exports = {};
vm.runInNewContext(code, {
  exports,
  require: (name) => imports[name] ?? require(name),
  ref: vue.ref,
  shallowRef: vue.shallowRef,
  useI18n: () => ({ locale: vue.ref("nl") }),
  JSON,
});

function node(type, text = "") {
  return { type, text, props: {}, children: [], parent: null };
}
const renderer = vue.createRenderer({
  createElement: (type) => node(type),
  createText: (text) => node("#text", text),
  createComment: (text) => node("#comment", text),
  setText: (el, text) => (el.text = text),
  setElementText: (el, text) => (el.text = text),
  patchProp: (el, key, _, value) => (el.props[key] = value),
  insert: (el, parent, anchor) => {
    if (el.parent) {
      el.parent.children.splice(el.parent.children.indexOf(el), 1);
    }
    el.parent = parent;
    const index = anchor ? parent.children.indexOf(anchor) : -1;
    if (index < 0) parent.children.push(el);
    else parent.children.splice(index, 0, el);
  },
  remove: (el) => {
    if (el.parent) el.parent.children.splice(el.parent.children.indexOf(el), 1);
  },
  parentNode: (el) => el.parent,
  nextSibling: (el) =>
    el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
});

function descendants(root) {
  return [root, ...root.children.flatMap(descendants)];
}

function mount(editable) {
  const root = node("root");
  const app = renderer.createApp(exports.default, {
    editable,
    content: {
      tiles: [
        {
          image: { url: "/one.jpg" },
          title: "Eerste",
          link: { url: "/link", target: "_blank" },
        },
        { type: "video", videoCode: { value: "vid" } },
        { image: { url: "" } },
        { image: { url: "/two.jpg" }, title: "Tweede", links: [] },
      ],
    },
  });
  app.component("PMGVideoPlayer", empty);
  app.component("Icon", empty);
  app.component("PMGSwitch", empty);
  app.component("SharedInput", empty);
  app.mount(root);
  return { root, app };
}

test("public image buttons open the correct image and retain legacy links", () => {
  opened.length = 0;
  const { root, app } = mount(false);
  const elements = descendants(root);
  const images = elements.filter(
    (el) =>
      el.type === "button" && el.props["aria-label"]?.startsWith("Vergroot"),
  );
  assert.equal(images.length, 2);
  assert.deepEqual(Array.from(lightboxImages), ["/one.jpg", "/two.jpg"]);
  images[1].props.onClick();
  images[0].props.onClick();
  assert.deepEqual(opened, [1, 0]);
  const link = elements.find(
    (el) => el.type === "a" && el.props.href === "/link",
  );
  assert.equal(link.props.target, "_blank");
  app.unmount();
});

test("editor retains non-interactive images and does not mount a lightbox", () => {
  lightboxImages = undefined;
  const { root, app } = mount(true);
  const elements = descendants(root);
  assert.equal(lightboxImages, undefined);
  assert.equal(
    elements.some(
      (el) =>
        el.type === "button" && el.props["aria-label"]?.startsWith("Vergroot"),
    ),
    false,
  );
  assert.ok(
    elements.some((el) => el.type === "img" && el.props.src === "/one.jpg"),
  );
  app.unmount();
});
