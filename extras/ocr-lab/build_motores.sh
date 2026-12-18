#!/bin/bash
# build_motores.sh <node_modules> <out> : copia solo los archivos que usa la app
set -e; NM=$1; O=$2; rm -rf "$O"; mkdir -p $O/tesseract/core $O/tesseract/lang $O/paddle/ort $O/paddle/modelos $O/pdfjs $O/zxing
cp $NM/tesseract.js/dist/tesseract.min.js $NM/tesseract.js/dist/worker.min.js $O/tesseract/
cp $NM/tesseract.js-core/tesseract-core-*lstm.wasm.js $O/tesseract/core/
cp $NM/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz $O/tesseract/lang/
cp $NM/onnxruntime-web/dist/ort.wasm.min.js $NM/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs $NM/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm $O/paddle/ort/
cp $NM/@gutenye/ocr-models/assets/ch_PP-OCRv4_rec_infer.onnx $NM/@gutenye/ocr-models/assets/ch_PP-OCRv4_det_infer.onnx $O/paddle/modelos/
cp $NM/pdfjs-dist/legacy/build/pdf.min.mjs $NM/pdfjs-dist/legacy/build/pdf.worker.min.mjs $O/pdfjs/
cp $NM/zxing-wasm/dist/iife/reader/index.js $O/zxing/; cp $NM/zxing-wasm/dist/reader/zxing_reader.wasm $O/zxing/
for d in tesseract.js tesseract.js-core onnxruntime-web pdfjs-dist zxing-wasm @gutenye/ocr-models; do for l in LICENSE LICENSE.md license; do [ -f $NM/$d/$l ] && mkdir -p $O/licencias && cp $NM/$d/$l "$O/licencias/$(echo $d|tr / -).txt" && break; done; done
du -sh $O; du -sh $O/*
