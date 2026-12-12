"use client";

import { createContext, useContext, type ReactNode } from "react";

export interface ClassTeacherDisplay {
  teacherName: string | null;
  teacherAvatarUrl: string | null;
}

const ClassTeacherContext = createContext<ClassTeacherDisplay | null>(null);

export function ClassTeacherProvider({
  teacherName,
  teacherAvatarUrl,
  children,
}: ClassTeacherDisplay & { children: ReactNode }) {
  return (
    <ClassTeacherContext.Provider value={{ teacherName, teacherAvatarUrl }}>
      {children}
    </ClassTeacherContext.Provider>
  );
}

export function useClassTeacherDisplay(): ClassTeacherDisplay | null {
  return useContext(ClassTeacherContext);
}
