/** The post office, off the main thread, so that no signature ever costs a frame. */
import { Post } from './post.js';

let post = null;
onmessage = ({ data }) => {
  if (data.do === 'open') {
    post = new Post({
      relays: data.relays,
      onMessage: (word, from, what) => postMessage({ word, from, what }),
      onUp: (up) => postMessage({ up }),
    });
    postMessage({ me: post.me });
    // A hidden page gets no frames, and its own timers all but stop. Ours do not.
    setInterval(() => postMessage({ beat: true, line: post.line }), 1000);
  } else if (data.do === 'listen') post?.listen(data.words);
  else if (data.do === 'say') post?.say(data.word, data.what);
  else if (data.do === 'close') { post?.close(); close(); }
};
