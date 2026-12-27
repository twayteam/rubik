# Tự giải Rubik

Trang web 3D dạy bé 10–12 tuổi tự giải khối Rubik 3x3 bằng tiếng Việt. Lộ trình 8 chặng; mỗi chặng có bốn bước: xem mẫu, làm theo mũi tên, tự làm, làm trên khối thật. Có chế độ tự giải cả khối với gợi ý từng bước.

Trang tĩnh, không tài khoản, tiến độ lưu trên máy của bé (localStorage).

## Chạy

```
npm install
npm run dev      # chạy thử
npm test         # kiểm thử luật khối, lời giải và bài học
npm run build    # ra thư mục dist/, đưa thư mục này lên bất kỳ máy chủ tĩnh nào
```

## Cấu trúc

- `src/cube.ts`: luật khối 3x3, không dính đến 3D.
- `src/solve.ts`: cách giải theo tầng và bộ gợi ý.
- `src/lesson.ts`: nội dung 8 chặng.
- `src/view.ts`: khối 3D (Three.js), vuốt để xoay, mũi tên.
- `src/main.ts`: lộ trình, các bước học, tự giải.
