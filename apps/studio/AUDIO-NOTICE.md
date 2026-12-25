# Sound in the recording booth

The booth writes MP3 files in the browser with
[wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders) (MIT License), which contains
the [LAME](https://lame.sourceforge.io) MP3 encoder 3.100 under the
[GNU Library General Public License](https://www.gnu.org/licenses/old-licenses/lgpl-2.0.html).
Neither was changed. The source of the encoder
is linked above, and another build can be put in its place by replacing the package and building
Studio again.
