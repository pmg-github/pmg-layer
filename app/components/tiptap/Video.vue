<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { FetchError } from "ofetch";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/vue-3";
import VideoLibraryButton from "../block-editor/VideoLibraryButton.vue";
import VideoPlayer from "../VideoPlayer.vue";
import Modal from "../Modal.vue";
import { useFetchVideos } from "~/composables/useFetchVideos";

interface VideoAttrs {
  videoId?: string;
  autoplay?: boolean;
  muted?: boolean;
}

interface VideoExtensionOptions {
  portalCode?: string;
}

interface VideoResponse {
  bunnyVideoId?: string;
  sources?: Array<{ src?: string; type?: string }>;
  poster?: string;
  tracks?: Array<{
    kind?: string;
    src?: string;
    label?: string;
    srclang?: string;
    default?: boolean;
  }>;
  title?: string;
  jobCode?: string;
}

const props = defineProps<NodeViewProps>();

const BUNNY_LIBRARY_ID = "698074";

const { getVideo } = useFetchVideos();
const { locale } = useI18n();

const isEditable = computed(() => props.editor.isEditable ?? false);
const isEditing = ref(false);

const portalCode = computed(
  () =>
    (props.extension.options as VideoExtensionOptions | undefined)
      ?.portalCode ?? "",
);

const videoAttrs = computed<VideoAttrs>(() => props.node.attrs as VideoAttrs);

const videoId = computed(() => String(videoAttrs.value.videoId || ""));

const autoplay = computed(() => Boolean(videoAttrs.value.autoplay));

const muted = computed(() => autoplay.value);

const hasVideoReference = computed(() => Boolean(videoId.value.trim()));

const draftVideoId = ref("");
const draftAutoplay = ref(false);
const draftSelection = ref<{ value: string; key: string } | null>(null);
const pickerLanguage = computed(
  () => normalizeVideoReference(draftVideoId.value).language || locale.value,
);

const resolvedVideo = ref<VideoResponse | null>(null);
const isLoadingVideo = ref(false);
const videoNotFound = ref(false);

const normalizeVideoReference = (reference: string) => {
  const trimmedReference = reference.trim();
  const match = trimmedReference.match(/^(.*?)[_-]([a-z]{2})$/i);

  const jobCode = match?.[1]?.trim();
  const language = match?.[2]?.toLowerCase();

  if (!jobCode || !language) {
    return {
      jobCode: trimmedReference,
    };
  }

  return {
    jobCode,
    language,
  };
};

const getVideoWithDutchFallback = async (
  jobCode: string,
  language = locale.value,
): Promise<VideoResponse | null> => {
  try {
    const video = await getVideo(jobCode, language);
    if (video?.bunnyVideoId || video?.sources?.length) {
      return video;
    }
  } catch (error) {
    if (!(error instanceof FetchError) || error.statusCode !== 404) {
      throw error;
    }
  }

  return language === "nl" ? null : getVideo(jobCode, "nl");
};

const loadVideo = async () => {
  const reference = videoId.value.trim();

  if (!reference) {
    resolvedVideo.value = null;
    videoNotFound.value = false;
    isLoadingVideo.value = false;
    return;
  }

  const { jobCode, language } = normalizeVideoReference(reference);

  resolvedVideo.value = null;
  videoNotFound.value = false;
  isLoadingVideo.value = true;

  try {
    const video = await getVideoWithDutchFallback(jobCode, language);

    const hasPlayableSource = Boolean(
      video?.bunnyVideoId || video?.sources?.length,
    );

    if (!video || !hasPlayableSource) {
      videoNotFound.value = true;
      return;
    }

    resolvedVideo.value = video;
  } catch {
    resolvedVideo.value = null;
    videoNotFound.value = true;
  } finally {
    isLoadingVideo.value = false;
  }
};

watch(
  videoId,
  () => {
    void loadVideo();
  },
  { immediate: true },
);

const hasNativeSources = computed(() =>
  Boolean(resolvedVideo.value?.sources?.length),
);

const useBunnyPlayer = computed(() =>
  Boolean(resolvedVideo.value?.bunnyVideoId),
);

const hasPlayableVideo = computed(() =>
  Boolean(
    resolvedVideo.value?.bunnyVideoId || resolvedVideo.value?.sources?.length,
  ),
);

const embedUrl = computed(() => {
  if (!resolvedVideo.value?.bunnyVideoId) {
    return "";
  }

  const params = new URLSearchParams();

  params.set("autoplay", String(autoplay.value));
  params.set("muted", String(muted.value));

  if (portalCode.value) {
    params.set("data-theme", portalCode.value);
  }

  return `https://player.mediadelivery.net/embed/${BUNNY_LIBRARY_ID}/${resolvedVideo.value.bunnyVideoId}?${params.toString()}`;
});

const openEditor = () => {
  if (!isEditable.value) {
    return;
  }

  draftVideoId.value = videoId.value;
  draftAutoplay.value = autoplay.value;
  const reference = normalizeVideoReference(videoId.value);
  draftSelection.value = reference.jobCode
    ? {
        value: reference.jobCode,
        key: resolvedVideo.value?.title || reference.jobCode,
      }
    : null;
  isEditing.value = true;
};

const selectVideo = (selection: { value: string; key: string }) => {
  const explicitLanguage = normalizeVideoReference(draftVideoId.value).language;
  draftSelection.value = selection;
  draftVideoId.value = explicitLanguage
    ? `${selection.value}_${explicitLanguage}`
    : selection.value;
};

const applyVideo = () => {
  const trimmed = draftVideoId.value.trim();

  if (!trimmed || !props.updateAttributes) {
    return;
  }

  props.updateAttributes({
    videoId: trimmed,
    autoplay: draftAutoplay.value,
    muted: draftAutoplay.value,
  });

  isEditing.value = false;
};

const clearVideo = () => {
  if (props.deleteNode) {
    props.deleteNode();
    isEditing.value = false;
    return;
  }

  if (props.updateAttributes) {
    props.updateAttributes({
      videoId: "",
      autoplay: false,
      muted: false,
    });
  }

  isEditing.value = false;
};

const selectNode = () => {
  if (!isEditable.value) {
    return;
  }

  props.editor.chain().focus().setNodeSelection(props.getPos()).run();
};
</script>

<template>
  <NodeViewWrapper class="my-4 rounded-lg">
    <!-- No video configured -->
    <div
      v-if="!hasVideoReference"
      class="relative flex aspect-video flex-col items-center justify-center rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 p-6"
      :class="{
        'cursor-pointer hover:border-blue-400 hover:bg-blue-50': isEditable,
      }"
      @click="selectNode"
    >
      <div class="absolute left-3 top-3">
        <span
          class="inline-block rounded-full bg-gray-800 px-2 py-1 text-xs font-semibold text-white"
        >
          Video
        </span>
      </div>

      <h3 class="mb-2 text-lg font-medium text-gray-700">
        Geen video geselecteerd
      </h3>

      <p class="mb-4 text-center text-xs text-gray-400">
        Stel een video referentie in om deze blok weer te geven.
      </p>

      <button
        v-if="isEditable"
        type="button"
        class="rounded-lg bg-blue-600 px-6 py-3 text-sm font-medium text-white transition hover:bg-blue-700"
        @click.stop="openEditor"
      >
        Video selecteren
      </button>
    </div>

    <!-- Loading -->
    <div
      v-else-if="isLoadingVideo"
      class="relative flex aspect-video flex-col items-center justify-center rounded-lg border border-gray-200 bg-gray-50 p-6"
    >
      <div
        class="mb-3 h-6 w-6 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700"
      />

      <p class="text-sm text-gray-500">Video laden...</p>
    </div>

    <!-- Video reference exists, but translated video doesn't -->
    <div
      v-else-if="videoNotFound || !hasPlayableVideo"
      class="relative flex aspect-video flex-col items-center justify-center rounded-lg border-2 border-dashed border-amber-300 bg-amber-50 p-6"
      :class="{
        'cursor-pointer hover:border-amber-400': isEditable,
      }"
      @click="selectNode"
    >
      <div class="absolute left-3 top-3">
        <span
          class="inline-block rounded-full bg-amber-600 px-2 py-1 text-xs font-semibold text-white"
        >
          Video
        </span>
      </div>

      <h3 class="mb-2 text-lg font-medium text-gray-700">
        Video niet beschikbaar
      </h3>

      <p class="mb-1 text-center text-sm text-gray-600">
        Deze video is niet beschikbaar voor de geselecteerde taal.
      </p>

      <p class="mb-4 text-center text-xs text-gray-400">
        Referentie: {{ videoId }}
      </p>

      <button
        v-if="isEditable"
        type="button"
        class="rounded-lg bg-blue-600 px-6 py-3 text-sm font-medium text-white transition hover:bg-blue-700"
        @click.stop="openEditor"
      >
        Andere video selecteren
      </button>
    </div>

    <!-- Playable video -->
    <div
      v-else
      class="relative aspect-video w-full overflow-hidden rounded-lg bg-black"
    >
      <iframe
        v-if="useBunnyPlayer"
        :src="embedUrl"
        class="absolute inset-0 h-full w-full border-0"
        loading="lazy"
        allow="
          accelerometer;
          gyroscope;
          autoplay;
          encrypted-media;
          picture-in-picture;
        "
        allowfullscreen
      />

      <video
        v-else-if="hasNativeSources"
        :autoplay="autoplay"
        :muted="muted"
        :poster="resolvedVideo?.poster"
        controls
        crossorigin="anonymous"
        class="absolute inset-0 h-full w-full"
      >
        <source
          v-for="(source, index) in resolvedVideo?.sources"
          :key="index"
          :src="source.src"
          :type="source.type"
        />

        <track
          v-for="(track, index) in resolvedVideo?.tracks"
          :key="index"
          :kind="track.kind"
          :src="track.src"
          :label="track.label"
          :srclang="track.srclang"
          :default="track.default"
        />

        Your browser does not support the video tag.
      </video>

      <button
        v-if="isEditable && !props.selected"
        type="button"
        class="absolute inset-0 z-[1] cursor-pointer"
        title="Video selecteren"
        aria-label="Video selecteren"
        @click.stop="selectNode"
      />

      <button
        v-if="isEditable"
        type="button"
        class="absolute right-2 top-2 z-[2] rounded-full bg-gray-900/70 px-3 py-1 text-xs font-medium text-white hover:bg-gray-900"
        @click.stop="openEditor"
      >
        Edit
      </button>
    </div>

    <Modal
      :open="isEditable && isEditing"
      title="Video configureren"
      size="md"
      @update:open="isEditing = $event"
    >
      <div class="space-y-4">
        <div v-if="isEditing && draftSelection" class="space-y-2">
          <p class="text-sm font-medium text-gray-700">Geselecteerde video</p>
          <VideoPlayer
            :key="draftVideoId"
            :video-id="draftVideoId"
            :language="pickerLanguage"
            :portal-code="portalCode"
            class="overflow-hidden rounded-lg"
          />
          <div class="min-w-0">
            <p class="break-words text-sm font-medium text-gray-900">
              {{ draftSelection.key }}
            </p>
            <p class="break-all text-xs text-gray-500">{{ draftVideoId }}</p>
          </div>
        </div>
        <VideoLibraryButton
          variant="subtle"
          :show-selection="false"
          :selected="draftSelection"
          :language="pickerLanguage"
          @update:selected="selectVideo"
          >{{
            draftSelection ? "Andere video kiezen" : "Video kiezen"
          }}</VideoLibraryButton
        >

        <div class="flex items-center gap-6">
          <label class="inline-flex items-center gap-2 text-sm text-gray-700">
            <input v-model="draftAutoplay" type="checkbox" />
            Automatisch afspelen
          </label>
        </div>
      </div>

      <template #footer>
        <div class="flex items-center justify-between">
          <button
            type="button"
            class="rounded px-3 py-2 text-sm text-red-600 transition hover:bg-red-50"
            @click="clearVideo"
          >
            Verwijder
          </button>

          <div class="flex items-center gap-2">
            <button
              type="button"
              class="rounded px-4 py-2 text-sm text-gray-600 transition hover:bg-gray-100"
              @click="isEditing = false"
            >
              Annuleren
            </button>

            <button
              type="button"
              class="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              :disabled="!draftVideoId.trim()"
              @click="applyVideo"
            >
              Toepassen
            </button>
          </div>
        </div>
      </template>
    </Modal>
  </NodeViewWrapper>
</template>
