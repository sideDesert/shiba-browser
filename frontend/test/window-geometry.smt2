; One axis of fit() in src/shared/ui/window-geometry.ts.
; The same proof applies to both axes for finite measured extents.
(set-logic QF_LRA)
(declare-const stage Real)
(declare-const minimum Real)
(declare-const position Real)
(declare-const size Real)
(assert (>= stage 0))
(assert (>= minimum 0))

(define-fun min ((a Real) (b Real)) Real (ite (<= a b) a b))
(define-fun max ((a Real) (b Real)) Real (ite (>= a b) a b))
(define-fun fitted-size ((s Real)) Real (min stage (max (min stage minimum) s)))
(define-fun fitted-position ((p Real) (s Real)) Real (max 0 (min p (- stage (fitted-size s)))))

; Search for a frame escaping its stage or violating its effective minimum.
(push)
(assert (or (< (fitted-size size) (min stage minimum))
            (< (fitted-position position size) 0)
            (> (+ (fitted-position position size) (fitted-size size)) stage)))
(check-sat)
(pop)

; Search for movement or resizing when the fitted frame is fitted again.
(assert (or (distinct (fitted-size (fitted-size size)) (fitted-size size))
            (distinct (fitted-position (fitted-position position size) (fitted-size size))
                      (fitted-position position size))))
(check-sat)
